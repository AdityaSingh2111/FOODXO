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
  /** Optional additional class names for alignment or spacing. */
  readonly className?: string | undefined;
}

function hasSameOriginHistory(): boolean {
  if (typeof window === "undefined" || window.history.length <= 1 || !document.referrer) {
    return false;
  }

  try {
    return new URL(document.referrer).origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Renders a 44px+ Back button that invokes `router.back()` only for same-origin referrers,
 * safely falling back to `fallbackHref` (default `/`).
 */
export function AuthBackButton({
  fallbackHref = routes.public.home,
  className,
}: AuthBackButtonProps) {
  const router = useRouter();
  const safeFallback = sanitizeRedirectPath(fallbackHref, routes.public.home);

  function handleBack() {
    if (hasSameOriginHistory()) {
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
