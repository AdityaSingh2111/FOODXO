// src/features/discovery/kitchen-sticky-subheader.tsx
// Single 52px frosted sticky storefront mini-header anchoring cleanly at top-0 on mobile and top-16 on lg+.
"use client";

import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { PendingActionLink, StatusIndicator } from "@/components/ui";
import { routes } from "@/config/routes";
import { ShareKitchenButton } from "@/features/discovery/share-kitchen-button";
import { cn } from "@/lib/utils/cn";

export interface KitchenStickySubheaderProps {
  /** Storefront kitchen display name shown truncated next to the back action. */
  readonly kitchenName: string;
  /** Live order-acceptance flag driving the compact Open now / Paused badge. */
  readonly isAcceptingOrders: boolean;
  /** Verified storefront URL slug used by the compact header share action. */
  readonly kitchenSlug?: string | undefined;
  /** Optional canonical origin passed by Server Components for SSR/test determinism. */
  readonly baseUrl?: string | undefined;
}

/**
 * Reveals a single `52px` (`top-0 lg:top-16`) sticky storefront header (`<- Back`, truncated
 * kitchen name, Open/Paused status, and optional share trigger) once a 180px top sentinel leaves
 * the viewport via `IntersectionObserver` (zero main-thread `scroll` listeners).
 */
export function KitchenStickySubheader({
  kitchenName,
  isAcceptingOrders,
  kitchenSlug,
  baseUrl,
}: KitchenStickySubheaderProps) {
  const [visible, setVisible] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setVisible(!entry.isIntersecting);
      },
      { threshold: 0 }
    );

    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <div className="relative h-0 w-full">
      <div
        ref={sentinelRef}
        aria-hidden="true"
        data-testid="kitchen-sticky-sentinel"
        className="pointer-events-none absolute top-0 left-0 h-[180px] w-px"
      />
      <div
        role="region"
        aria-label={`${kitchenName} quick navigation`}
        aria-hidden={!visible || undefined}
        className={cn(
          "border-border-subtle bg-surface/95 fixed inset-x-0 top-0 z-[var(--z-sticky)] border-b pt-[env(safe-area-inset-top)] backdrop-blur-md transition-[transform,opacity] duration-[var(--duration-base)] ease-[var(--ease-standard)] motion-reduce:transition-none lg:top-16",
          visible ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-full opacity-0"
        )}
      >
        <div className="mx-auto flex h-[52px] max-w-7xl items-center justify-between gap-2 px-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-1.5">
            <PendingActionLink
              href={routes.public.kitchens}
              aria-label="Back to kitchens"
              spinnerPlacement="replace"
              tabIndex={visible ? undefined : -1}
              className="text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] min-w-[var(--control-hit-size)] shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
            </PendingActionLink>
            <p className="font-display text-text-primary truncate text-sm font-bold">
              {kitchenName}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <StatusIndicator
              label={isAcceptingOrders ? "Open now" : "Paused"}
              tone={isAcceptingOrders ? "success" : "neutral"}
              className="shrink-0"
            />
            {kitchenSlug ? (
              <ShareKitchenButton
                kitchenName={kitchenName}
                kitchenSlug={kitchenSlug}
                baseUrl={baseUrl}
                iconOnly
                tabIndex={visible ? undefined : -1}
                className="size-[var(--control-hit-size)] shrink-0 rounded-full px-0"
              />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
