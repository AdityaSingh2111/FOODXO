// src/app/admin/support/loading.tsx
// Loading skeleton matching /admin/support dispute queue layout.
import { Skeleton } from "@/components/ui";

/** Displays placeholder shimmer cards while `/admin/support` streams. */
export default function AdminSupportLoading() {
  return (
    <div role="status" aria-label="Loading admin support queue" className="space-y-4">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-44 w-full rounded-[var(--card-radius)]" />
      <Skeleton className="h-44 w-full rounded-[var(--card-radius)]" />
    </div>
  );
}
