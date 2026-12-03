// src/app/admin/broadcasts/loading.tsx
// Streaming skeleton matching AdminBroadcastComposer and campaign history cards.
import { Card, CardContent, CardHeader, Skeleton } from "@/components/ui";

/** Loading placeholder shown while `/admin/broadcasts` fetches campaigns and localities. */
export default function AdminBroadcastsLoading() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading broadcast console">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-48" />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-12 w-40 rounded-[var(--btn-radius)]" />
        </CardContent>
      </Card>
    </div>
  );
}
