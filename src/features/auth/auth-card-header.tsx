// src/features/auth/auth-card-header.tsx
// Shared auth brand mark, Google OAuth entry, and hairline divider for login and signup cards.
"use client";

import { UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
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
      <CardHeader className="space-y-3 pb-4">
        <Link
          href={routes.public.home}
          className="text-text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] w-fit items-center gap-2 rounded-[var(--radius-md)] pr-2 text-sm font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span
            aria-hidden="true"
            className="bg-primary text-primary-fg inline-flex size-8 items-center justify-center rounded-[var(--radius-md)] shadow-xs"
          >
            <UtensilsCrossed className="size-4" />
          </span>
          <span className="font-display text-base font-bold">{brandConfig.shortName}</span>
        </Link>

        <div className="space-y-1">
          <CardTitle className="text-xl sm:text-2xl">{title}</CardTitle>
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
