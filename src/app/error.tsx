// src/app/error.tsx
// Root App Router error boundary displaying brand mark, accessible ErrorState retry, and support cue.
"use client";

import Link from "next/link";

import { BrandLogo } from "@/components/brand/brand-logo";
import { Button, ErrorState } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";

export interface RootErrorProps {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}

/**
 * Recoverable root route error boundary surfacing safe retry controls without exposing internals.
 */
export default function RootError({ reset }: RootErrorProps) {
  const supportEmail = brandConfig.communications.supportEmail;

  return (
    <main
      id="main-content"
      className="bg-bg mx-auto flex min-h-screen w-full max-w-lg flex-col items-center justify-center gap-6 px-4 py-12"
    >
      <Link
        href={routes.public.home}
        aria-label={brandConfig.name}
        className="focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <BrandLogo variant="full" size="md" showTagline decorative />
      </Link>

      <h1 className="sr-only">{brandConfig.name} error recovery</h1>
      <h2 className="sr-only">Error details</h2>

      <ErrorState
        className="w-full"
        title="Something went wrong"
        description={`We couldn't load this ${brandConfig.name} page right now. Please try again.`}
        onRetry={reset}
        action={
          <Button asChild variant="outline" size="md">
            <Link href={routes.public.home}>Go to home</Link>
          </Button>
        }
      />

      <p className="text-text-tertiary text-center text-xs">
        {brandConfig.communications.supportLabel}
        {supportEmail ? (
          <>
            {" · "}
            <a href={`mailto:${supportEmail}`} className="text-text-link hover:underline">
              {supportEmail}
            </a>
          </>
        ) : null}
      </p>
    </main>
  );
}
