// src/features/auth/auth-card-header.tsx
// Shared auth brand mark, Google OAuth entry, and hairline divider for login and signup cards.
"use client";

import Link from "next/link";

import { BrandLogo } from "@/components/brand/brand-logo";
import { OfflineGuardBanner } from "@/components/patterns";
import { CardDescription, CardHeader } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { AuthBackButton } from "@/features/auth/auth-back-button";
import { GoogleOAuthButton } from "@/features/auth/google-oauth-button";

export interface AuthCardHeaderProps {
  readonly title: string;
  readonly description: string;
  readonly nextPath?: string | undefined;
  readonly onOAuthError?: ((message: string | null) => void) | undefined;
}

/**
 * Renders the brand home badge, card title/subtitle, and top Google OAuth CTA + email divider.
 */
export function AuthCardHeader({
  title,
  description,
  nextPath,
  onOAuthError,
}: AuthCardHeaderProps) {
  return (
    <>
      <CardHeader className="from-primary-subtle/40 space-y-3 bg-gradient-to-b to-transparent pb-4">
        <Link
          href={routes.public.home}
          aria-label={brandConfig.name}
          className="text-text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] w-fit items-center rounded-[var(--radius-md)] pr-2 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <BrandLogo variant="full" size="md" showTagline decorative />
        </Link>

        <div className="space-y-1">
          <h1 className="font-display text-text-primary text-xl leading-snug font-bold tracking-tight sm:text-2xl">
            {title}
          </h1>
          <CardDescription>{description}</CardDescription>
        </div>
      </CardHeader>

      <div className="space-y-4 px-[var(--card-padding)]">
        <GoogleOAuthButton nextPath={nextPath} onError={onOAuthError} />

        <div className="relative flex items-center py-0.5">
          <div className="border-border-subtle flex-1 border-t" />
          <span className="text-text-tertiary px-3 text-xs font-medium tracking-wide uppercase">
            or continue with email
          </span>
          <div className="border-border-subtle flex-1 border-t" />
        </div>
      </div>
    </>
  );
}

/**
 * Accessible form-level alert container rendered consistently across auth cards.
 */
export function AuthFormErrorAlert({ message }: { readonly message: string | null }) {
  if (!message) {
    return null;
  }
  return (
    <div
      role="alert"
      className="border-error/30 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2.5 text-sm font-medium"
    >
      {message}
    </div>
  );
}

export interface AuthCardFrameProps {
  /** Safe relative destination used when no same-origin browser history exists. */
  readonly backFallbackHref?: string | undefined;
  /** Forces Back button to use `backFallbackHref` directly (e.g., immediately after sign-out). */
  readonly preferBackFallback?: boolean | undefined;
  /** Main auth card rendered inside the centered container. */
  readonly children: React.ReactNode;
}

/**
 * Framed auth container mounting the `Back` control, offline banner, card slot, and `/support` link.
 */
export function AuthCardFrame({
  backFallbackHref,
  preferBackFallback,
  children,
}: AuthCardFrameProps) {
  return (
    <div className="mx-auto w-full max-w-md space-y-4">
      <div className="flex items-center justify-between gap-2">
        <AuthBackButton fallbackHref={backFallbackHref} preferFallback={preferBackFallback} />
      </div>

      <OfflineGuardBanner />

      {children}

      <p className="text-text-secondary flex flex-wrap items-center justify-center gap-x-1.5 text-center text-xs">
        <span>Having trouble signing in?</span>
        <Link
          href={routes.public.support}
          className="text-text-link hover:text-primary-hover focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Need help?
        </Link>
      </p>
    </div>
  );
}
