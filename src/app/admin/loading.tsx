// src/app/admin/loading.tsx
// Admin Live Ops Command Center App Router loading boundary rendered inside AdminPortalLayout.
import { Card, CardContent, CardHeader, Skeleton } from "@/components/ui";

const METRIC_CARD_SLOTS = ["tiffins", "meals", "payments", "kyc"] as const;
const QUEUE_ROW_SLOTS = ["row-1", "row-2", "row-3", "row-4"] as const;

function QueuePanelSkeleton() {
  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-border-subtle flex flex-row items-center justify-between gap-2 border-b pb-3">
        <div className="min-w-0 space-y-1.5">
          <Skeleton className="h-5 w-44 max-w-full" />
          <Skeleton className="h-3.5 w-56 max-w-full" />
        </div>
        <Skeleton className="h-6 w-16 shrink-0 rounded-[var(--badge-radius)]" />
      </CardHeader>
      <CardContent className="divide-border-subtle divide-y pt-0">
        {QUEUE_ROW_SLOTS.map((rowKey) => (
          <div
            key={rowKey}
            className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 space-y-1.5">
              <Skeleton className="h-4 w-44 max-w-full" />
              <Skeleton className="h-3.5 w-56 max-w-full" />
            </div>
            <Skeleton className="h-11 w-28 shrink-0 rounded-[var(--btn-radius)]" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/**
 * Displays inner command-center metrics and review queue skeletons while `/admin` streams.
 */
export default function AdminCommandCenterLoading() {
  return (
    <section
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label="Loading admin command center"
      className="space-y-6"
    >
      <span className="sr-only">Loading admin command center</span>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <Skeleton className="h-8 w-64 max-w-full sm:h-9 sm:w-80" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-6 w-36 shrink-0 rounded-[var(--badge-radius)]" />
      </div>

      <div className="flex items-center gap-2 overflow-hidden">
        <Skeleton className="h-11 w-32 shrink-0 rounded-[var(--badge-radius)]" />
        <Skeleton className="h-11 w-28 shrink-0 rounded-[var(--badge-radius)]" />
        <Skeleton className="h-11 w-32 shrink-0 rounded-[var(--badge-radius)]" />
        <Skeleton className="h-11 w-28 shrink-0 rounded-[var(--badge-radius)]" />
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {METRIC_CARD_SLOTS.map((slot) => (
          <Card key={slot} className="flex flex-col justify-between">
            <CardHeader className="space-y-2 pb-2">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-24 max-w-full" />
                <Skeleton className="size-4 shrink-0 rounded-sm" />
              </div>
              <Skeleton className="h-8 w-16" />
            </CardHeader>
            <CardContent className="space-y-2 pt-0">
              <Skeleton className="h-3.5 w-32 max-w-full" />
              <Skeleton className="h-4 w-20" />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <QueuePanelSkeleton />
        <QueuePanelSkeleton />
      </div>
    </section>
  );
}
