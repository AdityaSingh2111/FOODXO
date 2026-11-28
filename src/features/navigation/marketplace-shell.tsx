// src/features/navigation/marketplace-shell.tsx
// Responsive customer navigation layout shell wrapping mobile bottom navigation and desktop sidebar.
"use client";

import { Home, LogIn, LogOut, MapPin, Receipt, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { OfflineGuardBanner } from "@/components/patterns";
import { Button, NavigationShell } from "@/components/ui";
import { appConfig } from "@/config/app";
import { routes } from "@/config/routes";
import { signOutAction } from "@/server/actions/auth.actions";

import type { NavigationItem } from "@/components/ui";

export interface MarketplaceShellProps {
  /** Whether the visitor holds an authenticated Supabase SSR session. */
  isAuthenticated: boolean;
  /** Optional floating slot forwarded to `NavigationShell`. */
  floatingSlot?: React.ReactNode | undefined;
  /** Main scrollable page content. */
  children: React.ReactNode;
}

function isRouteActive(pathname: string, href: string): boolean {
  if (href === routes.public.home) {
    return pathname === routes.public.home;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Shared customer-facing navigation chrome built atop `NavigationShell`, mounting
 * `OfflineGuardBanner` globally and exposing Sign In / Sign Out actions cleanly.
 */
export function MarketplaceShell({
  isAuthenticated,
  floatingSlot,
  children,
}: MarketplaceShellProps) {
  const pathname = usePathname() ?? routes.public.home;

  const navItems: readonly NavigationItem[] = [
    {
      id: "home",
      label: "Explore",
      href: routes.public.home,
      icon: <Home className="size-4" />,
      isActive: isRouteActive(pathname, routes.public.home),
    },
    {
      id: "kitchens",
      label: "Kitchens",
      href: routes.public.kitchens,
      icon: <UtensilsCrossed className="size-4" />,
      isActive: isRouteActive(pathname, routes.public.kitchens),
    },
    {
      id: "orders",
      label: "Orders",
      href: routes.customer.orders,
      icon: <Receipt className="size-4" />,
      isActive: isRouteActive(pathname, routes.customer.orders),
    },
    {
      id: "addresses",
      label: "Addresses",
      href: routes.customer.addresses,
      icon: <MapPin className="size-4" />,
      isActive: isRouteActive(pathname, routes.customer.addresses),
    },
  ];

  const headerSlot = (
    <div className="flex items-center justify-between gap-3">
      <Link
        href={routes.public.home}
        className="font-display text-text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center gap-2 text-base font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <span className="truncate">{appConfig.name}</span>
      </Link>

      {isAuthenticated ? (
        <form action={signOutAction} className="shrink-0">
          <Button type="submit" variant="ghost" size="md" aria-label="Sign out">
            <LogOut aria-hidden="true" className="size-4" />
            <span className="lg:hidden">Sign out</span>
          </Button>
        </form>
      ) : (
        <Button asChild variant="outline" size="md" className="shrink-0">
          <Link href={routes.auth.login}>
            <LogIn aria-hidden="true" className="size-4" />
            <span>Sign in</span>
          </Link>
        </Button>
      )}
    </div>
  );

  return (
    <NavigationShell navItems={navItems} headerSlot={headerSlot} floatingSlot={floatingSlot}>
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 sm:px-6 sm:py-8">
        <OfflineGuardBanner />
        {children}
      </div>
    </NavigationShell>
  );
}
