// src/features/navigation/mobile-bottom-nav.tsx
// Persistent mobile-only fixed bottom tab bar with Home, Kitchens, Orders, and Account sheet.
"use client";

import {
  CalendarDays,
  ChefHat,
  Home,
  LifeBuoy,
  LogOut,
  MapPin,
  Receipt,
  ShieldCheck,
  User,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { BrandLogo } from "@/components/brand/brand-logo";
import {
  Badge,
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetTitle,
  Button,
} from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils/cn";
import { signOutAction } from "@/server/actions/auth.actions";

import type { MarketplaceAccountRole } from "@/features/navigation/header-account-menu";

export interface MobileBottomNavProps {
  /** Whether the visitor holds an authenticated session. */
  readonly isAuthenticated: boolean;
  /** Signed-in email shown inside the account sheet. */
  readonly userEmail?: string | null | undefined;
  /** Active database-verified roles controlling portal shortcuts inside the sheet. */
  readonly roles?: readonly MarketplaceAccountRole[] | undefined;
}

const MOBILE_TABS = [
  { id: "home", label: "Home", href: routes.public.home, icon: Home },
  { id: "kitchens", label: "Kitchens", href: routes.public.kitchens, icon: UtensilsCrossed },
  { id: "orders", label: "Orders", href: routes.customer.orders, icon: Receipt },
] as const;

function isTabActive(pathname: string, href: string): boolean {
  if (href === routes.public.home) {
    return pathname === routes.public.home;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

const TAB_ITEM_CLASS =
  "focus-visible:outline-focus-ring flex min-h-[var(--control-hit-size)] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-md)] px-1 py-1 text-[11px] font-medium transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2";

/**
 * Persistent bottom navigation bar (`lg:hidden`) respecting safe-area bottom insets and
 * rendering a Vaul `BottomSheet` for signed-in addresses, role switchers, and Sign Out.
 */
export function MobileBottomNav({ isAuthenticated, userEmail, roles = [] }: MobileBottomNavProps) {
  const pathname = usePathname() ?? routes.public.home;
  const [sheetOpen, setSheetOpen] = useState(false);

  const isAccountActive =
    pathname === routes.customer.addresses ||
    pathname.startsWith(`${routes.auth.login}/`) ||
    pathname === routes.auth.login ||
    pathname === routes.auth.signup;
  const isChef = roles.includes("chef");
  const isAdmin = roles.includes("admin");

  return (
    <>
      <div className="border-border bg-surface-overlay/95 fixed inset-x-0 bottom-0 z-[var(--z-sticky)] border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        <nav
          aria-label="Mobile navigation"
          className="mx-auto grid h-16 max-w-lg grid-cols-4 items-center gap-1 px-2"
        >
          {MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = isTabActive(pathname, tab.href);
            return (
              <Link
                key={tab.id}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  TAB_ITEM_CLASS,
                  active
                    ? "bg-primary-subtle text-primary font-semibold"
                    : "text-text-secondary hover:text-text-primary"
                )}
              >
                <Icon aria-hidden="true" className="size-4" />
                <span>{tab.label}</span>
              </Link>
            );
          })}

          {isAuthenticated ? (
            <button
              type="button"
              aria-expanded={sheetOpen}
              onClick={() => setSheetOpen(true)}
              className={cn(
                TAB_ITEM_CLASS,
                isAccountActive || sheetOpen
                  ? "bg-primary-subtle text-primary font-semibold"
                  : "text-text-secondary hover:text-text-primary"
              )}
            >
              <User aria-hidden="true" className="size-4" />
              <span>Account</span>
            </button>
          ) : (
            <Link
              href={routes.auth.login}
              aria-current={isAccountActive ? "page" : undefined}
              className={cn(
                TAB_ITEM_CLASS,
                isAccountActive
                  ? "bg-primary-subtle text-primary font-semibold"
                  : "text-text-secondary hover:text-text-primary"
              )}
            >
              <User aria-hidden="true" className="size-4" />
              <span>Account</span>
            </Link>
          )}
        </nav>
      </div>

      {isAuthenticated ? (
        <BottomSheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <BottomSheetContent>
            <BottomSheetHeader>
              <BrandLogo variant="full" size="sm" decorative className="mb-1" />
              <BottomSheetTitle>Your {brandConfig.name} account</BottomSheetTitle>
              <BottomSheetDescription>
                {userEmail ?? "Manage delivery addresses, orders, and portals."}
              </BottomSheetDescription>
            </BottomSheetHeader>

            <nav aria-label="Mobile account links" className="flex flex-col gap-2">
              <Button asChild variant="outline" size="md" className="w-full justify-start gap-2.5">
                <Link href={routes.customer.subscriptions} onClick={() => setSheetOpen(false)}>
                  <CalendarDays aria-hidden="true" className="size-4" />
                  <span>My Tiffins</span>
                </Link>
              </Button>
              <Button asChild variant="outline" size="md" className="w-full justify-start gap-2.5">
                <Link href={routes.customer.addresses} onClick={() => setSheetOpen(false)}>
                  <MapPin aria-hidden="true" className="size-4" />
                  <span>Saved addresses</span>
                </Link>
              </Button>
              <Button asChild variant="outline" size="md" className="w-full justify-start gap-2.5">
                <Link href={routes.public.support} onClick={() => setSheetOpen(false)}>
                  <LifeBuoy aria-hidden="true" className="size-4" />
                  <span>Help &amp; Support</span>
                </Link>
              </Button>

              {isChef ? (
                <Button asChild variant="secondary" size="md" className="w-full justify-between">
                  <Link href={routes.chef.dashboard} onClick={() => setSheetOpen(false)}>
                    <span className="inline-flex items-center gap-2.5">
                      <ChefHat aria-hidden="true" className="size-4" />
                      <span>Chef Portal</span>
                    </span>
                    <Badge variant="accent">Chef</Badge>
                  </Link>
                </Button>
              ) : null}

              {isAdmin ? (
                <Button asChild variant="secondary" size="md" className="w-full justify-between">
                  <Link href={routes.admin.dashboard} onClick={() => setSheetOpen(false)}>
                    <span className="inline-flex items-center gap-2.5">
                      <ShieldCheck aria-hidden="true" className="size-4" />
                      <span>Admin Portal</span>
                    </span>
                    <Badge variant="accent">Admin</Badge>
                  </Link>
                </Button>
              ) : null}

              <form action={signOutAction} className="border-border-subtle border-t pt-2">
                <Button
                  type="submit"
                  variant="ghost"
                  size="md"
                  className="text-error hover:bg-error-bg w-full justify-start gap-2.5"
                >
                  <LogOut aria-hidden="true" className="size-4" />
                  <span>Sign out</span>
                </Button>
              </form>
            </nav>
          </BottomSheetContent>
        </BottomSheet>
      ) : null}
    </>
  );
}
