// src/features/navigation/marketplace-header.tsx
// Full-bleed frosted-glass sticky top header streamlined for single-row mobile and full desktop nav.
"use client";

import { Search, ShoppingBag, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { HeaderAccountMenu } from "@/features/navigation/header-account-menu";
import { HeaderLocalitySelect } from "@/features/navigation/header-locality-select";
import { useSessionCartSummary } from "@/lib/cart/session-cart";
import { cn } from "@/lib/utils/cn";

import type { MarketplaceAccountRole } from "@/features/navigation/header-account-menu";
import type { HeaderLocalityOption } from "@/features/navigation/header-locality-select";

export type { HeaderLocalityOption };

export interface MarketplaceHeaderProps {
  /** Active database-driven service localities shown in the top locality selector. */
  readonly localities?: readonly HeaderLocalityOption[] | undefined;
  /** Active locality slug (`"all"` or slug) highlighted in the locality selector. */
  readonly activeLocalitySlug?: string | undefined;
  /** Optional callback fired alongside router navigation when the visitor switches locality. */
  readonly onLocalityChange?: ((localitySlug: string) => void) | undefined;
  /** Whether the visitor holds an authenticated SSR session. */
  readonly isAuthenticated: boolean;
  /** Signed-in email displayed inside the role-aware account menu. */
  readonly userEmail?: string | null | undefined;
  /** Active roles unlocking Chef and Admin quick portal switchers. */
  readonly roles?: readonly MarketplaceAccountRole[] | undefined;
  /** Optional explicit cart badge count override (defaults to synced sessionStorage cart count). */
  readonly cartCount?: number | undefined;
  /** Optional explicit destination URL for the cart badge trigger. */
  readonly cartHref?: string | undefined;
}

const DISCOVERY_LINKS = [
  { id: "explore", label: "Explore", href: routes.public.home },
  { id: "kitchens", label: "Kitchens", href: routes.public.kitchens },
  { id: "orders", label: "Orders", href: routes.customer.orders },
] as const;

function isRouteActive(pathname: string, href: string): boolean {
  if (href === routes.public.home) {
    return pathname === routes.public.home;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Sticky frosted-glass top navigation header keeping mobile (`< lg`) strictly to Brand, Locality
 * Pill, and Cart badge in one clean row while revealing full links + account menu on desktop.
 */
export function MarketplaceHeader({
  localities = [],
  activeLocalitySlug,
  onLocalityChange,
  isAuthenticated,
  userEmail,
  roles = [],
  cartCount,
  cartHref,
}: MarketplaceHeaderProps) {
  const pathname = usePathname() ?? routes.public.home;
  const router = useRouter();
  const sessionCart = useSessionCartSummary();
  const [selectedLocality, setSelectedLocality] = useState(activeLocalitySlug ?? "all");

  const effectiveLocality = activeLocalitySlug ?? selectedLocality;
  const effectiveCartCount = cartCount ?? sessionCart.itemCount;
  const resolvedCartHref = cartHref ?? sessionCart.checkoutHref ?? routes.public.kitchens;

  function handleLocalitySelection(nextSlug: string) {
    setSelectedLocality(nextSlug);
    onLocalityChange?.(nextSlug);
    const destination =
      nextSlug === "all"
        ? routes.public.kitchens
        : `${routes.public.kitchens}?locality=${encodeURIComponent(nextSlug)}`;
    router.push(destination);
  }

  return (
    <header className="border-border bg-surface/85 sticky top-0 z-[var(--z-sticky)] w-full border-b backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
        <Link
          href={routes.public.home}
          aria-label={brandConfig.name}
          className="text-text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] shrink-0 items-center gap-2 rounded-[var(--radius-md)] pr-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span
            aria-hidden="true"
            className="bg-primary text-primary-fg inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] shadow-xs sm:size-9"
          >
            <UtensilsCrossed className="size-4" />
          </span>
          <span className="font-display text-sm font-bold tracking-tight sm:text-lg">
            <span className="xl:hidden">{brandConfig.shortName}</span>
            <span className="hidden xl:inline">{brandConfig.name}</span>
          </span>
        </Link>

        <HeaderLocalitySelect
          localities={localities}
          value={effectiveLocality}
          onValueChange={handleLocalitySelection}
        />

        <nav
          aria-label="Primary discovery navigation"
          className="hidden items-center gap-1 lg:flex"
        >
          {DISCOVERY_LINKS.map((item) => {
            const active = isRouteActive(pathname, item.href);
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "focus-visible:outline-focus-ring inline-flex min-h-[var(--btn-height-md)] items-center rounded-[var(--radius-md)] px-3 text-sm font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2",
                  active
                    ? "bg-primary-subtle text-primary font-semibold"
                    : "text-text-secondary hover:bg-surface-muted hover:text-text-primary"
                )}
              >
                {item.label}
              </Link>
            );
          })}
          <Link
            href={`${routes.public.kitchens}#kitchen-search`}
            className="text-text-secondary hover:bg-surface-muted hover:text-text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--btn-height-md)] items-center gap-1.5 rounded-[var(--radius-md)] px-3 text-sm font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <Search aria-hidden="true" className="size-4" />
            <span>Search</span>
          </Link>
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            asChild
            variant={effectiveCartCount > 0 ? "primary" : "secondary"}
            size="md"
            className="gap-1.5 rounded-[var(--badge-radius)] px-2.5 sm:gap-2 sm:px-3"
          >
            <Link
              href={resolvedCartHref}
              aria-label={
                effectiveCartCount > 0
                  ? `Cart (${effectiveCartCount} ${effectiveCartCount === 1 ? "item" : "items"})`
                  : "Cart (empty)"
              }
            >
              <ShoppingBag aria-hidden="true" className="size-4 shrink-0" />
              <span className="hidden sm:inline">Cart</span>
              <span
                aria-hidden="true"
                className={cn(
                  "tabular-nums-currency inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold",
                  effectiveCartCount > 0
                    ? "bg-bg text-primary"
                    : "bg-border-subtle text-text-primary"
                )}
              >
                {effectiveCartCount}
              </span>
            </Link>
          </Button>

          <div className="hidden lg:block">
            <HeaderAccountMenu
              isAuthenticated={isAuthenticated}
              userEmail={userEmail}
              roles={roles}
            />
          </div>
        </div>
      </div>
    </header>
  );
}
