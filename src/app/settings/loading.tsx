// src/app/settings/loading.tsx
// Streaming skeleton matching compact mobile header and /settings card stack.
import { Card, CardContent, CardHeader, Skeleton } from "@/components/ui";
import { MarketplaceLoadingShell } from "@/features/discovery/loading-skeletons";

/** Skeleton matching `/settings` sections while SSR data streams. */
export default function SettingsLoading() {
  return (
    <MarketplaceLoadingShell label="Loading settings" headerVariant="compact">
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        {[1, 2, 3].map((idx) => (
          <Card key={idx}>
            <CardHeader>
              <Skeleton className="h-5 w-48" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-11 w-44 rounded-[var(--btn-radius)]" />
            </CardContent>
          </Card>
        ))}
      </div>
    </MarketplaceLoadingShell>
  );
}
