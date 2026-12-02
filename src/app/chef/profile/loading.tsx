// src/app/chef/profile/loading.tsx
// Instant loading skeleton rendered inside ChefPortalLayout while /chef/profile streams.
import { Card, CardContent, CardHeader, Skeleton } from "@/components/ui";

const FIELD_SLOTS = ["name", "gender", "dob", "phone"] as const;
const DOC_SLOTS = ["fssai", "govt-id", "kitchen-photo"] as const;

/** Displays form and KYC slot skeletons while `/chef/profile` authenticates and loads private PII. */
export default function ChefProfileLoading() {
  return (
    <section
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label="Loading chef profile and verification"
      className="space-y-5"
    >
      <span className="sr-only">Loading chef profile and verification</span>

      <Skeleton className="h-11 w-40 rounded-[var(--btn-radius)]" />

      <div className="space-y-2">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>

      <Card>
        <CardHeader className="space-y-2">
          <Skeleton className="h-5 w-56 max-w-full" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {FIELD_SLOTS.map((slot) => (
            <div key={slot} className="space-y-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-11 w-full rounded-[var(--input-radius)]" />
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="space-y-3">
        {DOC_SLOTS.map((slot) => (
          <Card key={slot}>
            <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-60 max-w-full" />
              </div>
              <Skeleton className="h-11 w-32 rounded-[var(--btn-radius)]" />
            </CardContent>
          </Card>
        ))}
      </div>

      <Skeleton className="h-12 w-full rounded-[var(--btn-radius)] sm:w-56" />
    </section>
  );
}
