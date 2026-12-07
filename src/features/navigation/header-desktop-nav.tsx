// src/features/navigation/header-desktop-nav.tsx
// Single-row desktop primary discovery navigation links (Home, Kitchens, Tiffins, Orders).
"use client";

import Link from "next/link";

import { LinkPendingSpinner } from "@/components/ui/link-pending-indicator";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils/cn";

export interface HeaderDesktopNavProps {
  /** Current normalized pathname used to highlight the active top-level destination. */
  readonly pathname: string;
}

const DISCOVERY_LINKS = [
  { id: "home", label: "Home", href: routes.public.home },
  { id: "kitchens", label: "Kitchens", href: routes.public.kitchens },
  { id: "tiffins", label: "Tiffins", href: routes.public.tiffins },
  { id: "orders", label: "Orders", href: routes.customer.orders },
] as const;

function isRouteActive(pathname: string, href: string): boolean {
  if (href === routes.public.home) {
    return pathname === routes.public.home;
  }
  if (href === routes.public.tiffins) {
    return (
      pathname === routes.public.tiffins ||
      pathname.startsWith(`${routes.public.tiffins}/`) ||
      pathname === routes.customer.subscriptions ||
      pathname.startsWith(`${routes.customer.subscriptions}/`)
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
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
      {DISCOVERY_LINKS.map((item) => {
        const active = isRouteActive(pathname, item.href);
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
