// src/app/orders/[id]/invoice/loading.tsx
// Skeleton placeholder preventing layout shift while loading an order's GST tax invoice.
import { Skeleton } from "@/components/ui";

/** Loading skeleton for `/orders/[id]/invoice`. */
export default function OrderInvoiceLoading() {
  return (
    <main className="bg-bg mx-auto max-w-3xl space-y-4 px-4 py-8">
      <div className="flex justify-between">
        <Skeleton className="h-11 w-36" />
        <Skeleton className="h-11 w-36" />
      </div>
      <Skeleton className="h-[520px] w-full rounded-[var(--card-radius)]" />
    </main>
  );
}
