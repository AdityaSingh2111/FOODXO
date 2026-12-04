// src/app/admin/error.tsx
// Segment error boundary isolating Admin Portal crashes from the public storefront root boundary.
"use client";

import { PortalErrorBoundary } from "@/components/patterns/portal-error-boundary";
import { routes } from "@/config/routes";

export interface AdminSegmentErrorProps {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
  readonly retry?: (() => void) | undefined;
}

/** Recoverable `/admin/*` segment error boundary preserving Admin Portal navigation. */
export default function AdminSegmentError({ error, reset, retry }: AdminSegmentErrorProps) {
  return (
    <PortalErrorBoundary
      error={error}
      portalName="Admin Portal"
      dashboardHref={routes.admin.dashboard}
      dashboardLabel="Admin overview"
      reset={reset}
      retry={retry}
    />
  );
}
