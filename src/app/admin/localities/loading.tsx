// src/app/admin/localities/loading.tsx
// Loading skeleton matching /admin/localities layout to prevent layout shift during streaming.
import { Card, CardContent, CardHeader, Skeleton } from "@/components/ui";

const KPI_SLOTS = ["total", "active", "pincodes"] as const;
const ROW_SLOTS = ["row-1", "row-2", "row-3", "row-4"] as const;

/**
 * Displays service locality KPI and row skeletons while `/admin/localities` loads.
 */
export default function AdminLocalitiesLoading() {
  return (
    <section
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label="Loading service localities"
      className="space-y-6"
    >
      <span className="sr-only">Loading service localities</span>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <Skeleton className="h-8 w-52 max-w-full sm:h-9 sm:w-64" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-11 w-36 shrink-0 rounded-[var(--btn-radius)]" />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {KPI_SLOTS.map((slot) => (
          <Card key={slot}>
            <CardHeader className="pb-1">
              <Skeleton className="h-3.5 w-28" />
            </CardHeader>
            <CardContent className="pt-0">
              <Skeleton className="h-8 w-12" />
            </CardContent>
          </Card>
        ))}
      </div>

      <Skeleton className="h-11 w-full max-w-md rounded-[var(--input-radius)]" />

      <div className="space-y-3">
        {ROW_SLOTS.map((row) => (
          <Card key={row}>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="space-y-1.5">
                <Skeleton className="h-5 w-36" />
                <Skeleton className="h-3.5 w-48" />
              </div>
              <div className="flex items-center gap-2">
                <Skeleton className="h-6 w-16 rounded-[var(--badge-radius)]" />
                <Skeleton className="h-11 w-20 rounded-[var(--btn-radius)]" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
