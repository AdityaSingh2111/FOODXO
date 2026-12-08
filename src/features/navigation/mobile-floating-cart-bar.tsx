// src/features/navigation/mobile-floating-cart-bar.tsx
// Top-level mobile floating terracotta View Cart Bar paired with GlobalCartDrawer and floating dock registry.
"use client";

import { ShoppingBag } from "lucide-react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { routes } from "@/config/routes";
import { isDiscoveryCartRoute } from "@/features/navigation/mobile-bottom-nav";
import { useIsBelowLgViewport, useSessionCartSummary } from "@/lib/cart/session-cart";
import { useRegisterFloatingDock } from "@/lib/ui/floating-dock-store";
import { formatInrFromPaise } from "@/lib/utils/money";

const GlobalCartDrawer = dynamic(
  () => import("@/features/cart/global-cart-drawer").then((mod) => mod.GlobalCartDrawer),
  { ssr: false, loading: () => null }
);

export interface MobileFloatingCartBarProps {
  /** True only on discovery routes (`/`, `/kitchens`) when no higher-priority dock is active. */
  readonly enabled: boolean;
  /** When true, renders in-flow inside a shared floating dock stack rather than fixed positioning. */
  readonly docked?: boolean | undefined;
}

/**
 * Compact terracotta floating cart dock rendered above `MobileBottomNav` on discovery routes
 * whenever the session cart holds items.
 */
export function MobileFloatingCartBar({ enabled, docked = false }: MobileFloatingCartBarProps) {
  const pathname = usePathname() ?? routes.public.home;
  const sessionCart = useSessionCartSummary();
  const isBelowLg = useIsBelowLgViewport();
  const [cartOpen, setCartOpen] = useState(false);
  const [hasOpenedCart, setHasOpenedCart] = useState(false);

  const isBarVisible = enabled && isDiscoveryCartRoute(pathname) && sessionCart.itemCount > 0;
  useRegisterFloatingDock(isBarVisible && isBelowLg);

  if (!isBarVisible && !cartOpen) {
    return null;
  }

  return (
    <>
      {isBarVisible ? (
        <aside
          aria-label="Cart summary bar"
          data-testid="mobile-floating-cart-bar"
          className={
            docked
              ? "pointer-events-auto w-full"
              : "fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[var(--z-sticky)] lg:inset-x-auto lg:right-6 lg:bottom-6 lg:w-full lg:max-w-sm"
          }
        >
          <div className="bg-primary text-primary-fg border-primary-hover/30 flex items-center justify-between gap-3 rounded-[var(--card-radius)] border px-4 py-2.5 shadow-lg">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {sessionCart.itemCount} {sessionCart.itemCount === 1 ? "item" : "items"} ·{" "}
                <span className="tabular-nums-currency font-bold">
                  {formatInrFromPaise(sessionCart.subtotalPaise)}
                </span>
              </p>
              {sessionCart.kitchenName ? (
                <p className="text-primary-fg/95 truncate text-xs">{sessionCart.kitchenName}</p>
              ) : null}
            </div>

            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => {
                setHasOpenedCart(true);
                setCartOpen(true);
              }}
              className="bg-bg text-primary hover:bg-surface shrink-0 gap-1.5 font-semibold"
            >
              <ShoppingBag aria-hidden="true" className="size-4" />
              <span>View Cart</span>
            </Button>
          </div>
        </aside>
      ) : null}

      {cartOpen || hasOpenedCart ? (
        <GlobalCartDrawer open={cartOpen} onOpenChange={setCartOpen} />
      ) : null}
    </>
  );
}
