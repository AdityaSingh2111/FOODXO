// src/features/navigation/marketplace-header.tsx
// Full-bleed frosted-glass sticky top header with 2-row mobile and 1-row desktop layout, global search, sliding Veg switch, and GlobalCartDrawer.
"use client";

import { ChevronDown, MapPin, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { GlobalCartDrawer } from "@/features/cart/global-cart-drawer";
import { LocationPickerSheet } from "@/features/location/location-picker-sheet";
import { HeaderAccountMenu } from "@/features/navigation/header-account-menu";
import { HeaderSearchBar } from "@/features/navigation/header-search-bar";
import { VegModeToggle } from "@/features/navigation/veg-mode-toggle";
import { useSessionCartSummary } from "@/lib/cart/session-cart";
import { useDeviceLocation } from "@/lib/location/device-location";
import { cn } from "@/lib/utils/cn";

import type { MarketplaceAccountRole } from "@/features/navigation/header-account-menu";

export interface HeaderLocalityOption {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface MarketplaceHeaderProps {
  /** Active database-driven service localities shown in the location picker sheet. */
  readonly localities?: readonly HeaderLocalityOption[] | undefined;
  /** Active locality slug (`"all"` or slug) highlighted in the location picker. */
  readonly activeLocalitySlug?: string | undefined;
  /** Optional SSR-resolved location label shown prior to client hydration. */
  readonly initialLocationLabel?: string | undefined;
  /** Optional SSR-resolved `?q=` search query passed on `/kitchens`. */
  readonly initialSearchQuery?: string | undefined;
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
  /** Optional explicit checkout URL fallback when `cartCount` override is used. */
  readonly cartHref?: string | undefined;
  /** Optional SSR-resolved Pure Veg Mode boolean preventing initial switch flash. */
  readonly initialVegMode?: boolean | undefined;
}

const DISCOVERY_LINKS = [
  { id: "explore", label: "Explore", href: routes.public.home },
  { id: "kitchens", label: "Kitchens", href: routes.public.kitchens },
  { id: "orders", label: "Orders", href: routes.customer.orders },
  { id: "subscriptions", label: "Tiffins", href: routes.customer.subscriptions },
] as const;

function isRouteActive(pathname: string, href: string): boolean {
  if (href === routes.public.home) {
    return pathname === routes.public.home;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Sticky frosted-glass top navigation header rendering a 2-row mobile layout (Brand + Location +
 * Cart on Row 1; Search + Veg switch on Row 2) and a compact 1-row desktop layout with GlobalCartDrawer.
 */
export function MarketplaceHeader({
  localities = [],
  activeLocalitySlug,
  initialLocationLabel,
  initialSearchQuery,
  onLocalityChange,
  isAuthenticated,
  userEmail,
  roles = [],
  cartCount,
  cartHref,
  initialVegMode = false,
}: MarketplaceHeaderProps) {
  const pathname = usePathname() ?? routes.public.home;
  const router = useRouter();
  const sessionCart = useSessionCartSummary();
  const deviceLocation = useDeviceLocation();
  const [selectedLocality, setSelectedLocality] = useState(activeLocalitySlug ?? "all");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

  const effectiveLocality = activeLocalitySlug ?? selectedLocality;
  const activeLocalityName = localities.find((loc) => loc.slug === effectiveLocality)?.name;
  const locationPillLabel =
    activeLocalityName ?? deviceLocation?.label ?? initialLocationLabel ?? "Set Location";
  const effectiveCartCount = sessionCart.itemCount > 0 ? sessionCart.itemCount : (cartCount ?? 0);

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
      <div className="mx-auto grid w-full max-w-7xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2 sm:px-6 lg:flex lg:h-16 lg:flex-nowrap lg:items-center lg:justify-between lg:gap-2.5 lg:px-8 lg:py-0 xl:gap-3">
        <Link
          href={routes.public.home}
          aria-label={brandConfig.name}
          className="text-text-primary focus-visible:outline-focus-ring col-start-1 row-start-1 inline-flex min-h-[var(--control-hit-size)] shrink-0 items-center rounded-[var(--radius-md)] pr-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 lg:order-1"
        >
          <BrandLogo variant="full" size="sm" decorative />
        </Link>

        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={pickerOpen}
          aria-label={`Select delivery location (${locationPillLabel})`}
          data-testid="header-location-pill"
          className="border-border bg-bg/90 text-text-primary hover:bg-surface-muted focus-visible:outline-focus-ring col-start-2 row-start-1 inline-flex min-h-[var(--control-hit-size)] w-full min-w-0 items-center justify-between gap-1.5 rounded-[var(--badge-radius)] border px-2.5 text-xs font-medium shadow-xs transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-3 sm:text-sm lg:order-2 lg:w-auto lg:max-w-36 lg:flex-none xl:max-w-44"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <MapPin aria-hidden="true" className="text-primary size-4 shrink-0" />
            <span className="truncate">{locationPillLabel}</span>
          </span>
          <ChevronDown aria-hidden="true" className="text-text-secondary size-4 shrink-0" />
        </button>

        <div className="col-span-3 row-start-2 flex min-w-0 items-center gap-2 lg:contents">
          <HeaderSearchBar
            initialQuery={initialSearchQuery}
            activeLocalitySlug={effectiveLocality !== "all" ? effectiveLocality : undefined}
            className="min-w-0 flex-1 lg:order-3 lg:max-w-xs xl:max-w-sm"
          />

          <div className="shrink-0 lg:order-5">
            <VegModeToggle initialVegMode={initialVegMode} />
          </div>
        </div>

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
                  "focus-visible:outline-focus-ring inline-flex min-h-[var(--btn-height-md)] items-center rounded-[var(--radius-md)] px-2 text-sm font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 xl:px-3",
                  active
                    ? "bg-primary-subtle text-primary font-semibold"
                    : "text-text-secondary hover:bg-surface-muted hover:text-text-primary"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="col-start-3 row-start-1 flex shrink-0 items-center justify-end gap-2 lg:order-6">
          <Button
            type="button"
            variant={effectiveCartCount > 0 ? "primary" : "secondary"}
            size="md"
            onClick={() => setCartOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={cartOpen}
            data-testid="header-cart-button"
            aria-label={
              effectiveCartCount > 0
                ? `Cart (${effectiveCartCount} ${effectiveCartCount === 1 ? "item" : "items"})`
                : "Cart (empty)"
            }
            className="min-w-[var(--control-hit-size)] gap-1.5 rounded-[var(--badge-radius)] px-2.5 sm:gap-2 sm:px-3"
          >
            <ShoppingBag aria-hidden="true" className="size-4 shrink-0" />
            <span className="hidden sm:inline">Cart</span>
            <span
              aria-hidden="true"
              className={cn(
                "tabular-nums-currency inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold",
                effectiveCartCount > 0 ? "bg-bg text-primary" : "bg-border-subtle text-text-primary"
              )}
            >
              {effectiveCartCount}
            </span>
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

      <LocationPickerSheet
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        localities={localities}
        activeLocalitySlug={effectiveLocality}
        onLocalityChange={handleLocalitySelection}
      />

      <GlobalCartDrawer
        open={cartOpen}
        onOpenChange={setCartOpen}
        fallbackCount={cartCount}
        fallbackCheckoutHref={cartHref}
      />
    </header>
  );
}
