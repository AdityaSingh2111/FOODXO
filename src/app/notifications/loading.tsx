// src/app/notifications/loading.tsx
// App Router streaming skeleton matching compact 56px mobile / 64px desktop notification inbox layout.
import { Card, CardContent, Skeleton } from "@/components/ui";
import { MarketplaceLoadingShell } from "@/features/discovery/loading-skeletons";

/** Skeleton matching `/notifications` filter pills and alert cards while streaming. */
export default function NotificationsLoading() {
  return (
    <MarketplaceLoadingShell label="Loading notifications" headerVariant="compact">
      <div className="mx-auto w-full max-w-3xl space-y-5">
        <div className="hidden items-center justify-between lg:flex">
          <div className="space-y-2">
            <Skeleton className="h-8 w-44" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <Skeleton className="h-11 w-32 rounded-[var(--btn-radius)]" />
        </div>

        <div className="flex items-center gap-2">
          <Skeleton className="h-11 w-24 rounded-[var(--btn-radius)]" />
          <Skeleton className="h-11 w-24 rounded-[var(--btn-radius)]" />
        </div>

        <div className="space-y-3">
          {[1, 2, 3].map((idx) => (
            <Card key={idx}>
              <CardContent className="space-y-2 p-4">
                <Skeleton className="h-5 w-24 rounded-[var(--badge-radius)]" />
                <Skeleton className="h-4 w-3/5" />
                <Skeleton className="h-4 w-4/5" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </MarketplaceLoadingShell>
  );
}
