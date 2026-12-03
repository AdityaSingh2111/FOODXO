// src/app/admin/payouts/loading.tsx
// Loading skeleton preventing layout shift on `/admin/payouts`.
import { Skeleton } from "@/components/ui";

/** Loading skeleton for `/admin/payouts`. */
export default function AdminPayoutsLoading() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-44 w-full rounded-[var(--card-radius)]" />
        <Skeleton className="h-44 w-full rounded-[var(--card-radius)]" />
      </div>
      <Skeleton className="h-56 w-full rounded-[var(--card-radius)]" />
    </div>
  );
}
