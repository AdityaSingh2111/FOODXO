// src/features/auth/auth-back-button.tsx
// Safe same-origin history Back button with 44px+ touch target and fallback navigation.
"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui";
import { routes } from "@/config/routes";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { cn } from "@/lib/utils/cn";

export interface AuthBackButtonProps {
  /** Safe relative destination navigated to when no same-origin history exists. */
  readonly fallbackHref?: string | undefined;
  /** Bypasses `router.back()` and navigates to `fallbackHref` (e.g., immediately after sign-out). */
  readonly preferFallback?: boolean | undefined;
  /** Optional additional class names for alignment or spacing. */
  readonly className?: string | undefined;
}

const NON_RETURNABLE_REFERRER_PREFIXES: readonly string[] = [
  routes.admin.dashboard,
  routes.chef.dashboard,
  routes.auth.mfaChallenge,
  routes.auth.callback,
  routes.auth.signOut,
  routes.customer.settings,
  routes.customer.notifications,
  routes.customer.addresses,
  routes.customer.checkout,
  routes.customer.orders,
  routes.customer.subscriptions,
  routes.public.partnerApply,
];

function isNonReturnableReferrerPath(pathname: string): boolean {
  return NON_RETURNABLE_REFERRER_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function hasSameOriginHistory(): boolean {
  if (typeof window === "undefined" || window.history.length <= 1 || !document.referrer) {
    return false;
  }

  try {
    const referrerUrl = new URL(document.referrer);
    if (referrerUrl.origin !== window.location.origin) {
      return false;
    }
    // Avoid stepping back into protected portals or auth-gate routes that bounce back to login.
    return !isNonReturnableReferrerPath(referrerUrl.pathname);
  } catch {
    return false;
  }
}

/**
 * Renders a 44px+ Back button that invokes `router.back()` only for safe same-origin referrers,
 * safely falling back to `fallbackHref` (default `/`).
 */
export function AuthBackButton({
  fallbackHref = routes.public.home,
  preferFallback = false,
  className,
}: AuthBackButtonProps) {
  const router = useRouter();
  const safeFallback = sanitizeRedirectPath(fallbackHref, routes.public.home);

  function handleBack() {
    if (!preferFallback && hasSameOriginHistory()) {
      router.back();
      return;
    }
    router.push(safeFallback);
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="md"
      onClick={handleBack}
      className={cn(
        "border-border-subtle bg-surface-raised/90 text-text-primary hover:bg-surface-muted rounded-[var(--badge-radius)] border px-3.5 shadow-xs",
        className
      )}
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      <span>Back</span>
    </Button>
  );
}
