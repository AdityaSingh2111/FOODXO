// src/features/navigation/marketplace-header.tsx
// Frosted-glass sticky header with borderless location trigger, mobile scroll-collapsing Row 1, search, Veg toggle, and cart drawer.
"use client";

import { ChevronDown, MapPin, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { BrandLogo } from "@/components/brand/brand-logo";
import { Button, LinkPendingSpinner } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { GlobalCartDrawer } from "@/features/cart/global-cart-drawer";
import { LocationPickerSheet } from "@/features/location/location-picker-sheet";
import { HeaderAccountMenu } from "@/features/navigation/header-account-menu";
import { HeaderDesktopNav } from "@/features/navigation/header-desktop-nav";
import { HeaderSearchBar } from "@/features/navigation/header-search-bar";
import { VegModeToggle } from "@/features/navigation/veg-mode-toggle";
import { useSessionCartSummary } from "@/lib/cart/session-cart";
import { useDeviceLocation } from "@/lib/location/device-location";
import { cn } from "@/lib/utils/cn";
import { useScrollDirection } from "@/lib/utils/use-scroll-direction";
import { useIsBelowLgViewport } from "@/lib/utils/viewport";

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
  /** Signed-in full name displayed inside the role-aware account menu. */
  readonly userName?: string | null | undefined;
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

/**
 * Sticky frosted-glass top navigation header collapsing Row 1 (Logo + Location + Cart) on downward
 * mobile scroll while keeping Search + Veg Mode pinned and desktop 1-row links always visible.
 */
export function MarketplaceHeader({
  localities = [],
  activeLocalitySlug,
  initialLocationLabel,
  initialSearchQuery,
  onLocalityChange,
  isAuthenticated,
  userName,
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
  const { isHeaderCollapsed } = useScrollDirection();
  const isBelowLg = useIsBelowLgViewport();

  const [selectedLocality, setSelectedLocality] = useState(activeLocalitySlug ?? "all");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

  const effectiveLocality = activeLocalitySlug ?? selectedLocality;
  const activeLocalityName = localities.find((loc) => loc.slug === effectiveLocality)?.name;
  const locationPillLabel =
    activeLocalityName ?? deviceLocation?.label ?? initialLocationLabel ?? "Select area";
  const effectiveCartCount = sessionCart.itemCount > 0 ? sessionCart.itemCount : (cartCount ?? 0);

  const [prevCartCount, setPrevCartCount] = useState(effectiveCartCount);
  const [cartBumpKey, setCartBumpKey] = useState(0);

  if (effectiveCartCount !== prevCartCount) {
    setPrevCartCount(effectiveCartCount);
    if (effectiveCartCount > prevCartCount) {
      setCartBumpKey((prev) => prev + 1);
    }
  }

  const shouldCollapseRow1 = isBelowLg && isHeaderCollapsed && !pickerOpen && !cartOpen;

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
    <>
      <div
        aria-hidden="true"
        data-testid="marketplace-header-spacer"
        className="h-[calc(var(--control-hit-size)*2+1.5rem+1px+env(safe-area-inset-top))] w-full shrink-0 lg:hidden"
      />
      <header className="border-border bg-surface/85 fixed inset-x-0 top-0 z-[var(--z-sticky)] w-full border-b pt-[env(safe-area-inset-top)] backdrop-blur-md lg:sticky">
        <div className="mx-auto flex w-full max-w-7xl flex-col px-3 py-2 sm:px-6 lg:h-16 lg:flex-row lg:flex-nowrap lg:items-center lg:justify-between lg:gap-2.5 lg:px-8 lg:py-0 xl:gap-3">
          <div
            data-testid="header-row-1"
            data-collapsed={shouldCollapseRow1 ? "true" : "false"}
            aria-hidden={shouldCollapseRow1 || undefined}
            className={cn(
              "grid transition-[grid-template-rows,opacity,margin] duration-[var(--duration-base)] ease-[var(--ease-standard)] motion-reduce:transition-none lg:contents",
              shouldCollapseRow1
                ? "pointer-events-none mb-0 grid-rows-[0fr] opacity-0 lg:pointer-events-auto lg:opacity-100"
                : "mb-2 grid-rows-[1fr] opacity-100 lg:mb-0"
            )}
          >
            <div className="grid min-h-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 overflow-hidden lg:contents">
              <Link
                href={routes.public.home}
                aria-label={brandConfig.name}
                tabIndex={shouldCollapseRow1 ? -1 : undefined}
                className="text-text-primary focus-visible:outline-focus-ring col-start-1 row-start-1 inline-flex min-h-[var(--control-hit-size)] shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] pr-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 lg:order-1"
              >
                <BrandLogo variant="full" size="sm" decorative />
                <LinkPendingSpinner />
              </Link>

              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                tabIndex={shouldCollapseRow1 ? -1 : undefined}
                aria-haspopup="dialog"
                aria-expanded={pickerOpen}
                aria-label={`Select delivery location (${locationPillLabel})`}
                data-testid="header-location-pill"
                className="text-text-primary hover:bg-surface-muted/75 focus-visible:outline-focus-ring col-start-2 row-start-1 inline-flex min-h-[var(--control-hit-size)] w-full min-w-0 items-center justify-start gap-1 rounded-[var(--radius-lg)] px-1.5 text-sm font-semibold transition-[background-color,transform] duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none motion-reduce:active:scale-100 sm:px-2 lg:order-2 lg:w-auto lg:max-w-36 lg:flex-none xl:max-w-44"
              >
                <MapPin aria-hidden="true" className="text-primary size-4 shrink-0" />
                <span className="truncate">{locationPillLabel}</span>
                <ChevronDown aria-hidden="true" className="text-text-tertiary size-4 shrink-0" />
              </button>

              <div className="col-start-3 row-start-1 flex shrink-0 items-center justify-end gap-2 lg:order-6">
                <Button
                  type="button"
                  variant={effectiveCartCount > 0 ? "primary" : "secondary"}
                  size="md"
                  onClick={() => setCartOpen(true)}
                  tabIndex={shouldCollapseRow1 ? -1 : undefined}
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
                    key={cartBumpKey}
                    data-testid="header-cart-badge"
                    aria-hidden="true"
                    className={cn(
                      "tabular-nums-currency inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold",
                      effectiveCartCount > 0
                        ? "bg-bg text-primary"
                        : "bg-border-subtle text-text-primary",
                      cartBumpKey > 0 && "cart-badge-bump"
                    )}
                  >
                    {effectiveCartCount}
                  </span>
                </Button>

                <div className="hidden lg:block">
                  <HeaderAccountMenu
                    isAuthenticated={isAuthenticated}
                    userName={userName}
                    userEmail={userEmail}
                    roles={roles}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-2 lg:contents">
            <HeaderSearchBar
              initialQuery={initialSearchQuery}
              activeLocalitySlug={effectiveLocality !== "all" ? effectiveLocality : undefined}
              className="min-w-0 flex-1 lg:order-3 lg:max-w-xs xl:max-w-sm"
            />

            <div className="shrink-0 lg:order-5">
              <VegModeToggle initialVegMode={initialVegMode} />
            </div>
          </div>

          <HeaderDesktopNav pathname={pathname} />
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
    </>
  );
}
