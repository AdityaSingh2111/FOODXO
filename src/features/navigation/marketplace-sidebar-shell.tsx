// src/features/navigation/marketplace-sidebar-shell.tsx
// Sidebar navigation variant for MarketplaceShell rendered via NavigationShell.
"use client";

import { Home, LogIn, LogOut, MapPin, Receipt, UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { BrandFooter } from "@/components/brand/brand-footer";
import { BrandLogo } from "@/components/brand/brand-logo";
import { OfflineGuardBanner } from "@/components/patterns";
import { Button, NavigationShell, SubmitButton } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { signOutAction } from "@/server/actions/auth.actions";

import type { NavigationItem } from "@/components/ui";

export interface MarketplaceSidebarShellProps {
  readonly pathname: string;
  readonly isAuthenticated: boolean;
  readonly floatingSlot?: React.ReactNode | undefined;
  readonly children: React.ReactNode;
}

function isRouteActive(pathname: string, href: string): boolean {
  if (href === routes.public.home) {
    return pathname === routes.public.home;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Sidebar shell variant delegating mobile bottom nav + desktop left rail to `NavigationShell`.
 */
export function MarketplaceSidebarShell({
  pathname,
  isAuthenticated,
  floatingSlot,
  children,
}: MarketplaceSidebarShellProps) {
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
        aria-label={brandConfig.name}
        className="text-text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center gap-2 rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <BrandLogo variant="full" size="sm" decorative />
      </Link>
      {isAuthenticated ? (
        <form action={signOutAction} className="shrink-0">
          <SubmitButton variant="ghost" size="md" aria-label="Sign out">
            <LogOut aria-hidden="true" className="size-4" />
          </SubmitButton>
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
    <NavigationShell
      navItems={navItems}
      headerSlot={headerSlot}
      footerSlot={<BrandFooter />}
      floatingSlot={floatingSlot}
    >
      <div className="mx-auto w-full max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        <OfflineGuardBanner />
        {children}
      </div>
    </NavigationShell>
  );
}
