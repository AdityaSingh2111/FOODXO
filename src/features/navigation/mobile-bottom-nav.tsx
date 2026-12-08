// src/features/navigation/mobile-bottom-nav.tsx
// Floating 5-tab mobile bottom navigation with GPU-composited scroll compaction and zero scroll re-renders.
"use client";

import { CalendarDays, Home, Receipt, UtensilsCrossed, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { LinkPendingPulse } from "@/components/ui/link-pending-indicator";
import {
  MOBILE_BOTTOM_NAV_ITEMS,
  isDiscoveryCartRoute,
  isNavPrefixActive,
  isTopLevelMobileNavRoute,
} from "@/config/navigation";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils/cn";

import type { MobileNavIconKey } from "@/config/navigation";
import type { LucideIcon } from "lucide-react";

export { isDiscoveryCartRoute, isTopLevelMobileNavRoute };

const COMPACT_MIN_SCROLL_Y = 56;
const DOWNWARD_COMPACT_DELTA_PX = 14;
const UPWARD_EXPAND_DELTA_PX = 18;
const MOBILE_VIEWPORT_MEDIA_QUERY = "(max-width: 1023px)";

const MOBILE_NAV_ICONS: Record<MobileNavIconKey, LucideIcon> = {
  home: Home,
  kitchens: UtensilsCrossed,
  tiffins: CalendarDays,
  orders: Receipt,
  wallet: Wallet,
};

function readClampedScrollY(): number {
  if (typeof window === "undefined") {
    return 0;
  }
  const rawY = Math.max(0, window.scrollY || 0);
  if (rawY < COMPACT_MIN_SCROLL_Y) {
    return rawY;
  }
  const docEl = document.documentElement;
  // Clamp to scrollable document height so mobile bottom rubber-band bounce does not look like upward scroll.
  if (!docEl || docEl.scrollHeight <= 0 || window.innerHeight <= 0) {
    return rawY;
  }
  const maxScrollY = Math.max(0, docEl.scrollHeight - window.innerHeight);
  return Math.min(rawY, maxScrollY);
}

export interface MobileBottomNavProps {
  /** Shell-level gate ensuring non-discovery/non-tab chrome modes suppress bottom tabs. */
  readonly enabled?: boolean | undefined;
}

/**
 * Floating 5-tab mobile bottom navigation (`lg:hidden`) featuring Home, Kitchens, Tiffins, Orders,
 * and Wallet with CSS-driven GPU compaction on scroll, active pill highlighting, and safe-area insets.
 */
export function MobileBottomNav({ enabled = true }: MobileBottomNavProps = {}) {
  const pathname = usePathname() ?? routes.public.home;
  const shouldShow = enabled && isTopLevelMobileNavRoute(pathname);
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const navEl = navRef.current;
    if (!shouldShow || !navEl || typeof window === "undefined") {
      return;
    }

    let isCompact = false;
    let prevScrollY = readClampedScrollY();
    let downAnchorY = prevScrollY;
    let upAnchorY = prevScrollY;
    let rafId: number | null = null;
    let attached = false;

    const applyCompactState = (nextCompact: boolean) => {
      if (isCompact === nextCompact) {
        return;
      }
      isCompact = nextCompact;
      // Mutate DOM attribute directly so scroll transitions incur zero React re-renders.
      navEl.dataset.compact = nextCompact ? "true" : "false";
    };

    const resetScrollState = () => {
      const initialY = readClampedScrollY();
      prevScrollY = initialY;
      downAnchorY = initialY;
      upAnchorY = initialY;
      isCompact = false;
      navEl.dataset.compact = "false";
    };

    const flushScrollFrame = () => {
      rafId = null;
      const currentY = readClampedScrollY();

      if (currentY < COMPACT_MIN_SCROLL_Y) {
        prevScrollY = currentY;
        downAnchorY = currentY;
        upAnchorY = currentY;
        applyCompactState(false);
        return;
      }

      if (currentY < prevScrollY) {
        prevScrollY = currentY;
        downAnchorY = currentY;
        if (isCompact && upAnchorY - currentY >= UPWARD_EXPAND_DELTA_PX) {
          applyCompactState(false);
        }
        return;
      }

      if (currentY > prevScrollY) {
        prevScrollY = currentY;
        upAnchorY = currentY;
        if (!isCompact && currentY - downAnchorY >= DOWNWARD_COMPACT_DELTA_PX) {
          applyCompactState(true);
        }
      }
    };

    const handleScroll = () => {
      if (rafId !== null) {
        return;
      }
      rafId = window.requestAnimationFrame(flushScrollFrame);
    };

    const handleRouteRestore = () => {
      resetScrollState();
    };

    const attachListeners = () => {
      if (attached) return;
      attached = true;
      resetScrollState();
      window.addEventListener("scroll", handleScroll, { passive: true });
      window.addEventListener("popstate", handleRouteRestore);
      window.addEventListener("pageshow", handleRouteRestore);
    };

    const detachListeners = () => {
      if (!attached) return;
      attached = false;
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("popstate", handleRouteRestore);
      window.removeEventListener("pageshow", handleRouteRestore);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      applyCompactState(false);
    };

    const hasMatchMedia = typeof window.matchMedia === "function";
    const mobileMediaQuery = hasMatchMedia ? window.matchMedia(MOBILE_VIEWPORT_MEDIA_QUERY) : null;

    if (!mobileMediaQuery || mobileMediaQuery.matches) {
      attachListeners();
    } else {
      resetScrollState();
    }

    const handleViewportChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        attachListeners();
      } else {
        detachListeners();
      }
    };

    mobileMediaQuery?.addEventListener("change", handleViewportChange);

    return () => {
      mobileMediaQuery?.removeEventListener("change", handleViewportChange);
      detachListeners();
    };
  }, [shouldShow, pathname]);

  if (!shouldShow) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[var(--z-sticky)] px-2.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:px-4 lg:hidden">
      <nav
        ref={navRef}
        aria-label="Mobile navigation"
        data-testid="mobile-bottom-nav"
        data-compact="false"
        className="mobile-nav-pill pointer-events-auto relative mx-auto h-[60px] w-full max-w-md"
      >
        <span
          aria-hidden="true"
          className="mobile-nav-backdrop pointer-events-none absolute inset-0 rounded-[26px] border border-[var(--mobile-nav-border)] bg-[var(--mobile-nav-bg)] shadow-[var(--mobile-nav-shadow)]"
        />

        <ul className="relative z-[1] grid h-full grid-cols-5 items-center px-1.5">
          {MOBILE_BOTTOM_NAV_ITEMS.map((tab) => {
            const Icon = MOBILE_NAV_ICONS[tab.iconKey];
            const active = isNavPrefixActive(pathname, tab.matchPrefixes);

            return (
              <li key={tab.id} className="flex h-full min-w-0 items-center justify-center">
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  aria-label={tab.label}
                  {...(tab.href === routes.customer.wallet ? { prefetch: false as const } : {})}
                  className={cn(
                    "group focus-visible:outline-focus-ring relative flex h-full min-h-[var(--control-hit-size)] w-full min-w-[var(--control-hit-size)] flex-col items-center justify-center gap-[3px] rounded-[18px] px-0.5 text-[11px] leading-none transition-transform duration-[var(--duration-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] active:scale-[0.94] motion-reduce:transform-none motion-reduce:transition-none motion-reduce:active:scale-100",
                    active
                      ? "font-semibold text-[var(--mobile-nav-active-fg)]"
                      : "font-medium text-[var(--mobile-nav-fg)] hover:text-[var(--mobile-nav-fg-hover)]"
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mobile-nav-icon-slot relative flex h-7 w-11 items-center justify-center rounded-full sm:w-12",
                      active
                        ? "bg-[var(--mobile-nav-active-pill)] text-[var(--mobile-nav-active-fg)]"
                        : "group-hover:bg-surface-muted/75"
                    )}
                  >
                    <LinkPendingPulse className="top-0.5 right-1.5" />
                    <Icon aria-hidden="true" strokeWidth={1.9} className="size-[19px] shrink-0" />
                  </span>
                  <span className="mobile-nav-label max-w-full truncate whitespace-nowrap">
                    {tab.label}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
