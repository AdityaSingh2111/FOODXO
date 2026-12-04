// src/app/chef/error.tsx
// Segment error boundary isolating Chef Portal crashes from the public storefront root boundary.
"use client";

import { PortalErrorBoundary } from "@/components/patterns/portal-error-boundary";
import { routes } from "@/config/routes";

export interface ChefSegmentErrorProps {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
  readonly retry?: (() => void) | undefined;
}

/** Recoverable `/chef/*` segment error boundary preserving Chef Portal navigation. */
export default function ChefSegmentError({ error, reset, retry }: ChefSegmentErrorProps) {
  return (
    <PortalErrorBoundary
      error={error}
      portalName="Chef Portal"
      dashboardHref={routes.chef.dashboard}
      dashboardLabel="Chef overview"
      reset={reset}
      retry={retry}
    />
  );
}
