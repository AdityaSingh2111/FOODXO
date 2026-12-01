// src/app/chef/loading.tsx
// Chef workspace App Router loading boundary rendered inside ChefPortalLayout without duplicating PortalShell.
import { Card, CardContent, CardHeader, Skeleton } from "@/components/ui";

const KPI_CARD_SLOTS = ["schedules", "placed", "portions", "revenue"] as const;
const PREP_CARD_SLOTS = ["lunch-slot", "dinner-slot"] as const;

/**
 * Displays inner workspace KPI cards, live toggle banner, and prep schedule skeletons while `/chef` streams.
 */
export default function ChefWorkspaceLoading() {
  return (
    <section
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label="Loading chef workspace"
      className="space-y-6"
    >
      <span className="sr-only">Loading chef workspace</span>

      <div className="space-y-2">
        <Skeleton className="h-8 w-52 sm:h-9 sm:w-64" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <Skeleton className="h-7 w-56 max-w-full" />
            <Skeleton className="h-4 w-72 max-w-full" />
            <div className="flex flex-wrap gap-2 pt-1">
              <Skeleton className="h-6 w-32 rounded-[var(--badge-radius)]" />
              <Skeleton className="h-6 w-36 rounded-[var(--badge-radius)]" />
            </div>
          </div>

          <div className="border-border-subtle bg-surface flex items-center gap-3 rounded-[var(--radius-lg)] border px-4 py-3">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-6 w-11 rounded-full" />
          </div>
        </CardHeader>
      </Card>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {KPI_CARD_SLOTS.map((slot) => (
          <Card key={slot}>
            <CardHeader className="space-y-2 pb-2">
              <Skeleton className="h-4 w-24 max-w-full" />
              <Skeleton className="h-8 w-16" />
            </CardHeader>
            <CardContent className="pt-0">
              <Skeleton className="h-3.5 w-28 max-w-full" />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {PREP_CARD_SLOTS.map((cardKey) => (
          <Card key={cardKey}>
            <CardHeader className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-40 max-w-full" />
                <Skeleton className="h-6 w-24 shrink-0 rounded-[var(--badge-radius)]" />
              </div>
              <Skeleton className="h-4 w-56 max-w-full" />
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-3.5 w-16" />
                </div>
                <div className="bg-surface-muted h-2.5 w-full overflow-hidden rounded-full">
                  <Skeleton className="h-full w-2/3 rounded-full" />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Skeleton className="h-12 w-full rounded-[var(--btn-radius)] sm:w-44" />
                <Skeleton className="h-12 w-full rounded-[var(--btn-radius)] sm:w-36" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
