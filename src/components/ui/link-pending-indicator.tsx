// src/components/ui/link-pending-indicator.tsx
// Next.js 16 useLinkStatus() navigation indicators with 100ms anti-flash reveal and reduced-motion support.
"use client";

import { Loader2 } from "lucide-react";
import * as NextLink from "next/link";

import { cn } from "@/lib/utils/cn";

const FALLBACK_LINK_STATUS = { pending: false } as const;

function useFallbackLinkStatus(): { readonly pending: boolean } {
  return FALLBACK_LINK_STATUS;
}

function resolveLinkStatusHook(): () => { readonly pending: boolean } {
  try {
    return typeof NextLink.useLinkStatus === "function"
      ? NextLink.useLinkStatus
      : useFallbackLinkStatus;
  } catch {
    // Vitest's strict ESM module Proxy throws when accessing an omitted export on mocked `next/link`.
    return useFallbackLinkStatus;
  }
}

/**
 * Safely resolves Next.js 16 `useLinkStatus()` while falling back gracefully when
 * component test mocks of `next/link` omit the `useLinkStatus` export.
 */
export function useSafeLinkStatus(): { readonly pending: boolean } {
  const resolvedHook = resolveLinkStatusHook();
  return resolvedHook();
}

export interface LinkPendingIndicatorProps {
  /** Optional class overrides applied to the rendered indicator element. */
  readonly className?: string | undefined;
  /** Skip the 100ms anti-flash delay so action CTAs show instant (< 50ms) feedback. */
  readonly instant?: boolean | undefined;
}

/**
 * Subtle inline spinner for `<Link>` descendants while Next.js navigation is pending.
 * Delays appearance by 100ms via CSS keyframes by default so instant prefetched transitions never flash.
 */
export function LinkPendingSpinner({ className, instant = false }: LinkPendingIndicatorProps) {
  const { pending } = useSafeLinkStatus();

  if (!pending) {
    return null;
  }

  return (
    <span
      role="status"
      aria-label="Navigating"
      className={cn(
        !instant && "link-pending-reveal",
        "inline-flex shrink-0 items-center",
        className
      )}
    >
      <Loader2 aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" />
    </span>
  );
}

/**
 * Card-level pending overlay for `<Link>` descendants showing a slim terracotta progress bar
 * (`bg-primary`) and subtle surface feedback after a 100ms anti-flash delay.
 */
export function LinkPendingOverlay({ className }: LinkPendingIndicatorProps) {
  const { pending } = useSafeLinkStatus();

  if (!pending) {
    return null;
  }

  return (
    <span
      aria-hidden="true"
      data-testid="link-pending-overlay"
      className={cn(
        "link-pending-reveal bg-bg/35 pointer-events-none absolute inset-0 z-[2] block overflow-hidden rounded-[inherit]",
        className
      )}
    >
      <span className="bg-primary/20 relative block h-1 w-full overflow-hidden">
        <span className="bg-primary link-pending-bar block h-full w-full rounded-full" />
      </span>
    </span>
  );
}

/**
 * Compact pending pulse dot mounted inside mobile bottom navigation `<Link>` tabs.
 */
export function LinkPendingPulse({ className }: LinkPendingIndicatorProps) {
  const { pending } = useSafeLinkStatus();

  if (!pending) {
    return null;
  }

  return (
    <span
      aria-hidden="true"
      data-testid="link-pending-pulse"
      className={cn(
        "link-pending-reveal bg-primary pointer-events-none absolute top-1.5 right-3 block size-2 animate-pulse rounded-full motion-reduce:animate-none",
        className
      )}
    />
  );
}
