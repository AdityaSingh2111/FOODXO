// src/app/chef/payouts/loading.tsx
// Loading skeleton preventing layout shift on `/chef/payouts`.
import { Skeleton } from "@/components/ui";

/** Loading skeleton for `/chef/payouts`. */
export default function ChefPayoutsLoading() {
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <Skeleton className="h-28 w-full rounded-[var(--card-radius)]" />
        <Skeleton className="h-28 w-full rounded-[var(--card-radius)]" />
        <Skeleton className="h-28 w-full rounded-[var(--card-radius)]" />
      </div>
      <Skeleton className="h-64 w-full rounded-[var(--card-radius)]" />
    </div>
  );
}
