// src/features/navigation/header-desktop-nav.tsx
// Single-row desktop primary discovery navigation links (Home, Kitchens, Tiffins, Orders).
"use client";

import Link from "next/link";

import { LinkPendingSpinner } from "@/components/ui/link-pending-indicator";
import { DESKTOP_DISCOVERY_LINKS, isNavPrefixActive } from "@/config/navigation";
import { cn } from "@/lib/utils/cn";

export interface HeaderDesktopNavProps {
  /** Current normalized pathname used to highlight the active top-level destination. */
  readonly pathname: string;
}

/**
 * Desktop (`>= lg`) single-row navigation links rendered inside `MarketplaceHeader`.
 */
export function HeaderDesktopNav({ pathname }: HeaderDesktopNavProps) {
  return (
    <nav
      aria-label="Primary discovery navigation"
      className="hidden items-center gap-0.5 lg:order-4 lg:flex xl:gap-1"
    >
      {DESKTOP_DISCOVERY_LINKS.map((item) => {
        const active = isNavPrefixActive(pathname, item.matchPrefixes);
        return (
          <Link
            key={item.id}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "focus-visible:outline-focus-ring inline-flex min-h-[var(--btn-height-md)] items-center gap-1.5 rounded-[var(--radius-md)] px-2 text-sm font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 xl:px-3",
              active
                ? "bg-primary-subtle text-primary font-semibold"
                : "text-text-secondary hover:bg-surface-muted hover:text-text-primary"
            )}
          >
            <span>{item.label}</span>
            <LinkPendingSpinner />
          </Link>
        );
      })}
    </nav>
  );
}
