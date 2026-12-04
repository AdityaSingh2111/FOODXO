// src/components/patterns/portal-error-boundary.tsx
// Recoverable segment error boundary component shared cleanly by Admin and Chef portals.
"use client";

import Link from "next/link";

import { BrandLogo } from "@/components/brand/brand-logo";
import { Button, ErrorState } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { formatDevBoundaryError, useRouteErrorRecovery } from "@/lib/pwa/chunk-recovery";

export interface PortalErrorBoundaryProps {
  readonly error?: unknown;
  readonly portalName: string;
  readonly dashboardHref: string;
  readonly dashboardLabel: string;
  readonly reset: () => void;
  readonly retry?: (() => void) | undefined;
}

/** Shared client recovery boundary keeping Portal navigation accessible without leaking internals. */
export function PortalErrorBoundary({
  error,
  portalName,
  dashboardHref,
  dashboardLabel,
  reset,
  retry,
}: PortalErrorBoundaryProps) {
  useRouteErrorRecovery(error);
  const devDiagnostics = formatDevBoundaryError(error);
  const handleRetry = retry ?? reset;

  return (
    <main
      id="main-content"
      className="bg-bg mx-auto flex min-h-screen w-full max-w-lg flex-col items-center justify-center gap-6 px-4 py-12"
    >
      <Link
        href={dashboardHref}
        aria-label={`${brandConfig.name} ${portalName}`}
        className="focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <BrandLogo variant="full" size="md" decorative />
      </Link>

      <h1 className="sr-only">
        {brandConfig.name} {portalName} error recovery
      </h1>
      <h2 className="sr-only">Error details</h2>

      <ErrorState
        className="w-full"
        title={`Unable to load ${portalName}`}
        description="A temporary data or session error occurred. Retry below or return to overview."
        onRetry={handleRetry}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild variant="outline" size="md">
              <Link href={dashboardHref}>{dashboardLabel}</Link>
            </Button>
            <Button asChild variant="ghost" size="md">
              <Link href={routes.public.home}>Home</Link>
            </Button>
          </div>
        }
      />

      {devDiagnostics ? (
        <p
          data-testid="portal-error-dev-diagnostics"
          className="border-border-subtle bg-surface-muted text-text-secondary w-full rounded-[var(--radius-md)] border px-3 py-2 text-center font-mono text-xs break-words"
        >
          {devDiagnostics}
        </p>
      ) : null}
    </main>
  );
}
