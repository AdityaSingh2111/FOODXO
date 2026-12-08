// src/components/ui/navigation-shell.tsx
// Domain-agnostic role-aware shell rendering a mobile bottom bar (<1024px) and desktop sidebar (>=1024px).
"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetTitle,
} from "@/components/ui/bottom-sheet";
import { useFloatingNavScroll } from "@/lib/ui/use-floating-nav-scroll";
import { cn } from "@/lib/utils/cn";

export interface NavigationItem {
  /** Stable identifier for React keys. */
  id: string;
  /** Visible navigation label. */
  label: string;
  /** Target link href supplied by the calling feature or route config. */
  href: string;
  /** Decorative icon rendered beside or above the label. */
  icon: React.ReactNode;
  /** Optional unread/pending count badge shown when greater than zero. */
  badgeCount?: number | undefined;
  /** Marks the item as the active route (`aria-current="page"`). */
  isActive?: boolean | undefined;
}

export interface NavigationShellProps {
  /** Ordered list of navigation destinations. */
  navItems: readonly NavigationItem[];
  /** Optional branding or role switcher rendered at the top of the shell. */
  headerSlot?: React.ReactNode | undefined;
  /** Optional top-level footer landmark rendered beneath `<main>` outside `<aside>`. */
  footerSlot?: React.ReactNode | undefined;
  /** Optional floating banner/bar rendered above the mobile bottom navigation bar. */
  floatingSlot?: React.ReactNode | undefined;
  /** Accessible landmark label prefix for navigation regions. */
  navAriaLabel?: string | undefined;
  /** Route key resetting mobile adaptive scroll compaction on portal route changes. */
  activeRouteKey?: string | undefined;
  /** Main page content. */
  children: React.ReactNode;
  /** Optional class override on the outer layout wrapper. */
  className?: string | undefined;
}

/**
 * Shared responsive shell adapting between a fixed mobile bottom navigation bar (`< 1024px`)
 * and a persistent desktop left sidebar (`>= 1024px`).
 */
export function NavigationShell({
  navItems,
  headerSlot,
  footerSlot,
  floatingSlot,
  navAriaLabel = "Primary navigation",
  activeRouteKey,
  children,
  className,
}: NavigationShellProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);
  const hasOverflow = navItems.length > 5;
  const mobilePrimaryItems = hasOverflow ? navItems.slice(0, 4) : navItems;
  const mobileOverflowItems = hasOverflow ? navItems.slice(4) : [];
  const isOverflowActive = mobileOverflowItems.some((item) => item.isActive);
  const resolvedResetKey = activeRouteKey ?? navItems.find((item) => item.isActive)?.href ?? "";

  useFloatingNavScroll(navRef, {
    enabled: navItems.length > 0,
    resetKey: resolvedResetKey,
  });

  return (
    <div
      className={cn(
        "bg-bg text-text-primary flex min-h-screen w-full flex-col lg:flex-row",
        className
      )}
    >
      {/* Desktop sidebar (>= 1024px) */}
      <aside className="lg:border-border-subtle lg:bg-surface hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r">
        {headerSlot ? (
          <div className="border-border-subtle border-b px-4 py-4">{headerSlot}</div>
        ) : null}
        <nav aria-label={`${navAriaLabel} sidebar`} className="flex flex-1 flex-col gap-1 p-3">
          {navItems.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              aria-current={item.isActive ? "page" : undefined}
              className={cn(
                "flex min-h-[var(--btn-height-md)] items-center justify-between gap-3 rounded-[var(--radius-md)] px-3 py-2 font-sans text-sm font-medium",
                "transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
                "focus-visible:outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2",
                item.isActive
                  ? "bg-primary-subtle text-primary"
                  : "text-text-secondary hover:bg-surface-muted hover:text-text-primary"
              )}
            >
              <span className="flex items-center gap-3">
                <span aria-hidden="true" className="shrink-0">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </span>
              {item.badgeCount !== undefined && item.badgeCount > 0 ? (
                <span
                  aria-label={`${item.badgeCount} pending`}
                  className="bg-primary text-primary-fg inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums"
                >
                  {item.badgeCount}
                </span>
              ) : null}
            </Link>
          ))}
        </nav>
      </aside>

      {/* Mobile optional header (< 1024px) */}
      {headerSlot ? (
        <header className="border-border-subtle bg-bg/95 sticky top-0 z-[var(--z-sticky)] border-b px-3 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden">
          <div className="flex h-[52px] w-full items-center">{headerSlot}</div>
        </header>
      ) : null}

      {/* Main viewport region */}
      <div className="flex min-w-0 flex-1 flex-col">
        <main className={cn("flex-1", footerSlot ? "pb-6" : "pb-24 lg:pb-6")}>{children}</main>
        {footerSlot}

        {floatingSlot ? (
          <div className="fixed inset-x-0 bottom-[calc(4.875rem+env(safe-area-inset-bottom))] z-[var(--z-sticky)] px-4 lg:static lg:px-0">
            {floatingSlot}
          </div>
        ) : null}
      </div>

      {/* Floating mobile bottom navigation bar (< 1024px) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[var(--z-sticky)] px-2.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:px-4 lg:hidden">
        <nav
          ref={navRef}
          aria-label={`${navAriaLabel} bottom bar`}
          data-compact="false"
          className="mobile-nav-pill pointer-events-auto relative mx-auto h-[60px] w-full max-w-md"
        >
          <span
            aria-hidden="true"
            className="mobile-nav-backdrop pointer-events-none absolute inset-0 rounded-[26px] border-[1.5px] border-[var(--mobile-nav-border)] bg-[var(--mobile-nav-bg)] shadow-[var(--mobile-nav-shadow)]"
          />

          <ul className="relative z-[1] flex h-full items-center px-1.5">
            {mobilePrimaryItems.map((item) => (
              <li key={item.id} className="flex h-full min-w-0 flex-1 items-center justify-center">
                <Link
                  href={item.href}
                  aria-current={item.isActive ? "page" : undefined}
                  className={cn(
                    "group focus-visible:outline-focus-ring relative flex h-full min-h-[var(--control-hit-size)] w-full min-w-[var(--control-hit-size)] flex-col items-center justify-center gap-[3px] rounded-[18px] px-0.5 font-sans text-[11px] leading-none transition-transform duration-[var(--duration-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] active:scale-[0.94] motion-reduce:transform-none motion-reduce:transition-none motion-reduce:active:scale-100",
                    item.isActive
                      ? "font-semibold text-[var(--mobile-nav-active-fg)]"
                      : "font-medium text-[var(--mobile-nav-fg)] hover:text-[var(--mobile-nav-fg-hover)]"
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mobile-nav-icon-slot relative flex h-7 w-11 items-center justify-center rounded-full sm:w-12",
                      item.isActive
                        ? "ring-primary/30 bg-[var(--mobile-nav-active-pill)] text-[var(--mobile-nav-active-fg)] shadow-xs ring-1"
                        : "group-hover:bg-surface/70"
                    )}
                  >
                    {item.icon}
                    {item.badgeCount !== undefined && item.badgeCount > 0 ? (
                      <span className="bg-primary text-primary-fg absolute -top-1 -right-1 inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] leading-4 font-bold tabular-nums">
                        {item.badgeCount}
                      </span>
                    ) : null}
                  </span>
                  <span className="mobile-nav-label max-w-full truncate whitespace-nowrap">
                    {item.label}
                  </span>
                </Link>
              </li>
            ))}

            {hasOverflow ? (
              <li className="flex h-full min-w-0 flex-1 items-center justify-center">
                <button
                  type="button"
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen(true)}
                  className={cn(
                    "group focus-visible:outline-focus-ring relative flex h-full min-h-[var(--control-hit-size)] w-full min-w-[var(--control-hit-size)] flex-col items-center justify-center gap-[3px] rounded-[18px] px-0.5 font-sans text-[11px] leading-none transition-transform duration-[var(--duration-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] active:scale-[0.94] motion-reduce:transform-none motion-reduce:transition-none motion-reduce:active:scale-100",
                    isOverflowActive
                      ? "font-semibold text-[var(--mobile-nav-active-fg)]"
                      : "font-medium text-[var(--mobile-nav-fg)] hover:text-[var(--mobile-nav-fg-hover)]"
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mobile-nav-icon-slot relative flex h-7 w-11 items-center justify-center rounded-full sm:w-12",
                      isOverflowActive
                        ? "ring-primary/30 bg-[var(--mobile-nav-active-pill)] text-[var(--mobile-nav-active-fg)] shadow-xs ring-1"
                        : "group-hover:bg-surface/70"
                    )}
                  >
                    <MoreHorizontal
                      aria-hidden="true"
                      strokeWidth={1.9}
                      className="size-[19px] shrink-0"
                    />
                  </span>
                  <span className="mobile-nav-label max-w-full truncate whitespace-nowrap">
                    More
                  </span>
                </button>
              </li>
            ) : null}
          </ul>
        </nav>
      </div>

      {hasOverflow ? (
        <BottomSheet open={moreOpen} onOpenChange={setMoreOpen}>
          <BottomSheetContent>
            <BottomSheetHeader>
              <BottomSheetTitle>More sections</BottomSheetTitle>
              <BottomSheetDescription>
                Additional operational portal destinations.
              </BottomSheetDescription>
            </BottomSheetHeader>
            <nav aria-label={`${navAriaLabel} overflow`}>
              <ul className="space-y-1.5">
                {mobileOverflowItems.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      aria-current={item.isActive ? "page" : undefined}
                      onClick={() => setMoreOpen(false)}
                      className={cn(
                        "flex min-h-[var(--control-hit-size)] items-center justify-between gap-3 rounded-[var(--radius-md)] px-3.5 py-2.5 font-sans text-sm font-medium",
                        "focus-visible:outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2",
                        item.isActive
                          ? "bg-primary-subtle text-primary"
                          : "text-text-primary hover:bg-surface-muted"
                      )}
                    >
                      <span className="flex items-center gap-3">
                        <span aria-hidden="true" className="shrink-0">
                          {item.icon}
                        </span>
                        <span>{item.label}</span>
                      </span>
                      {item.badgeCount !== undefined && item.badgeCount > 0 ? (
                        <span className="bg-primary text-primary-fg inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums">
                          {item.badgeCount}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </BottomSheetContent>
        </BottomSheet>
      ) : null}
    </div>
  );
}
