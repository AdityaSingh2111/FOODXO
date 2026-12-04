// src/components/patterns/ssr-load-fallback.tsx
// Accessible inline SSR fallback view for protected routes experiencing temporary DB or account blocks.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button, ErrorState } from "@/components/ui";
import { routes } from "@/config/routes";

export interface SsrLoadFallbackProps {
  readonly kind: "not_found" | "forbidden" | "unavailable";
  readonly title: string;
  readonly description: string;
  readonly homeHref?: string | undefined;
  readonly homeLabel?: string | undefined;
  readonly renderTopHeading?: boolean | undefined;
}

/**
 * Renders a recoverable `ErrorState` inside page shells when SSR data loading fails, preventing
 * route crashes into root `error.tsx` and preserving accessible navigation + Retry controls.
 */
export function SsrLoadFallback({
  kind,
  title,
  description,
  homeHref = routes.public.home,
  homeLabel = "Go to home",
  renderTopHeading = true,
}: SsrLoadFallbackProps) {
  const router = useRouter();

  return (
    <div className="mx-auto w-full max-w-lg py-6 sm:py-10">
      {renderTopHeading ? (
        <>
          <h1 className="sr-only">{title}</h1>
          <h2 className="sr-only">Recovery options</h2>
        </>
      ) : (
        <h2 className="sr-only">Recovery options</h2>
      )}

      <ErrorState
        title={title}
        description={description}
        onRetry={kind === "unavailable" ? () => router.refresh() : undefined}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild variant="outline" size="md">
              <Link href={homeHref}>{homeLabel}</Link>
            </Button>
            <Button asChild variant="ghost" size="md">
              <Link href={routes.public.support}>Help &amp; Support</Link>
            </Button>
          </div>
        }
      />
    </div>
  );
}
