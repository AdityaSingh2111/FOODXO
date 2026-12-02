// src/features/discovery/kitchen-sticky-subheader.tsx
// Compact fixed storefront mini-header revealing below the main header after hero scroll.
"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { StatusIndicator } from "@/components/ui";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils/cn";
import { useScrollDirection } from "@/lib/utils/use-scroll-direction";

export interface KitchenStickySubheaderProps {
  /** Storefront kitchen display name shown truncated next to the back action. */
  readonly kitchenName: string;
  /** Live order-acceptance flag driving the compact Open now / Paused badge. */
  readonly isAcceptingOrders: boolean;
}

const STICKY_REVEAL_SCROLL_Y = 220;

/**
 * Reveals a sleek frosted mini-header (`<- Back`, kitchen name, and live Open now / Paused badge)
 * once the shopper scrolls past the main kitchen banner on `/kitchens/[slug]`.
 */
export function KitchenStickySubheader({
  kitchenName,
  isAcceptingOrders,
}: KitchenStickySubheaderProps) {
  const [visible, setVisible] = useState(false);
  const { isHeaderCollapsed } = useScrollDirection();

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    function syncVisibility(): void {
      setVisible(window.scrollY > STICKY_REVEAL_SCROLL_Y);
    }

    const frameId = window.requestAnimationFrame(syncVisibility);
    window.addEventListener("scroll", syncVisibility, { passive: true });
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("scroll", syncVisibility);
    };
  }, []);

  return (
    <div
      role="region"
      aria-label={`${kitchenName} quick navigation`}
      aria-hidden={!visible || undefined}
      className={cn(
        "border-border-subtle bg-surface/95 fixed inset-x-0 z-[calc(var(--z-sticky)-1)] border-b backdrop-blur-md transition-[top,transform,opacity] duration-[var(--duration-base)] ease-[var(--ease-standard)] motion-reduce:transition-none lg:top-[calc(4rem+env(safe-area-inset-top))]",
        isHeaderCollapsed
          ? "top-[calc(var(--header-mobile-collapsed-height)+env(safe-area-inset-top))]"
          : "top-[calc(var(--header-mobile-height)+env(safe-area-inset-top))]",
        visible ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-full opacity-0"
      )}
    >
      <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href={routes.public.kitchens}
            aria-label="Back to kitchens"
            tabIndex={visible ? undefined : -1}
            className="text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] min-w-[var(--control-hit-size)] shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
          </Link>
          <p className="font-display text-text-primary truncate text-sm font-bold">{kitchenName}</p>
        </div>

        <StatusIndicator
          label={isAcceptingOrders ? "Open now" : "Paused"}
          tone={isAcceptingOrders ? "success" : "neutral"}
          className="shrink-0"
        />
      </div>
    </div>
  );
}
