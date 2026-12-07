// src/features/orders/active-order-pill.tsx
// Floating dismissible live order tracker pill positioned safely above MobileBottomNav.
"use client";

import { ArrowRight, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { routes } from "@/config/routes";
import { useRegisterFloatingDock } from "@/lib/ui/floating-dock-store";
import { useIsBelowLgViewport } from "@/lib/utils/viewport";

import type { OrderStatus } from "@/lib/domain/state-machines";

export interface ActiveOrderPillData {
  readonly id: string;
  readonly orderNumber: string;
  readonly status: OrderStatus;
  readonly kitchenName: string;
  readonly totalPaise: number;
}

export interface ActiveOrderPillProps {
  /** Active in-flight order resolved cleanly server-side, or null/undefined when absent. */
  readonly order: ActiveOrderPillData | null | undefined;
  /** When true, renders in-flow inside a shared floating dock stack rather than fixed positioning. */
  readonly docked?: boolean | undefined;
  /** Shell-level gate disabling the tracker on transactional chrome routes. */
  readonly enabled?: boolean | undefined;
  /** Suppresses the tracker on `< lg` viewports when a higher-priority mobile dock is active. */
  readonly suppressOnMobile?: boolean | undefined;
}

const DISMISS_KEY_PREFIX = "homefood.dismiss-active-order.";
const DISMISS_EVENT = "homefood:active-order-dismiss";

const ACTIVE_STATUS_COPY: Partial<Record<OrderStatus, string>> = {
  awaiting_payment: "Finish UPI payment",
  placed: "Order placed · Waiting on kitchen",
  accepted: "Kitchen accepted your order",
  preparing: "Chef is cooking fresh",
  ready_for_pickup: "Packed & ready for dispatch",
  out_for_delivery: "On the way to you",
};

function shouldHideTrackerOnPath(pathname: string): boolean {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (
    normalized === routes.customer.checkout ||
    normalized.startsWith(`${routes.customer.checkout}/`)
  ) {
    return true;
  }
  if (
    normalized === routes.customer.orders ||
    normalized.startsWith(`${routes.customer.orders}/`)
  ) {
    return true;
  }
  if (normalized.startsWith(`${routes.customer.subscriptions}/`)) {
    return true;
  }
  if (normalized.startsWith(`${routes.public.kitchens}/`)) {
    return true;
  }
  if (
    normalized === routes.public.partnerApply ||
    normalized.startsWith(`${routes.public.partnerApply}/`)
  ) {
    return true;
  }
  if (
    normalized === routes.customer.addresses ||
    normalized.startsWith(`${routes.customer.addresses}/`)
  ) {
    return true;
  }
  return false;
}

function subscribeDismiss(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  window.addEventListener(DISMISS_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(DISMISS_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function isOrderDismissed(orderId: string | undefined): boolean {
  if (typeof window === "undefined" || !orderId) {
    return false;
  }
  try {
    return window.sessionStorage.getItem(`${DISMISS_KEY_PREFIX}${orderId}`) === "1";
  } catch {
    return false;
  }
}

/**
 * Reactive check determining whether `ActiveOrderPill` should render on the current route.
 */
export function useActiveOrderPillVisible(order: ActiveOrderPillData | null | undefined): boolean {
  const pathname = usePathname() ?? routes.public.home;
  const orderId = order?.id;

  const isDismissed = useSyncExternalStore(
    subscribeDismiss,
    () => isOrderDismissed(orderId),
    () => false
  );

  return Boolean(order) && !isDismissed && !shouldHideTrackerOnPath(pathname);
}

/**
 * High-contrast floating live order tracker bar offering 1-tap access to `/orders/[id]`
 * while staying clear of MobileBottomNav, checkout flows, and storefront sticky bars.
 */
export function ActiveOrderPill({
  order,
  docked = false,
  enabled = true,
  suppressOnMobile = false,
}: ActiveOrderPillProps) {
  const isBelowLg = useIsBelowLgViewport();
  const routeVisible = useActiveOrderPillVisible(order);
  const isVisible = enabled && routeVisible && !(suppressOnMobile && isBelowLg);
  useRegisterFloatingDock(isVisible);

  if (!order || !isVisible) {
    return null;
  }

  const statusText = ACTIVE_STATUS_COPY[order.status] ?? "Order in progress";

  function handleDismiss() {
    if (typeof window === "undefined") {
      return;
    }
    try {
      window.sessionStorage.setItem(`${DISMISS_KEY_PREFIX}${order!.id}`, "1");
    } catch {
      // Ignore storage failures cleanly.
    }
    window.dispatchEvent(new Event(DISMISS_EVENT));
  }

  return (
    <aside
      aria-label="Active order tracker"
      className={
        docked
          ? "pointer-events-auto w-full lg:max-w-sm lg:self-end"
          : "fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[var(--z-sticky)] lg:inset-x-auto lg:right-6 lg:bottom-6 lg:w-full lg:max-w-sm"
      }
    >
      <div className="border-border-control bg-surface-raised/95 flex items-center justify-between gap-3 rounded-[var(--card-radius)] border p-3 shadow-lg backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="relative flex size-3 shrink-0 items-center justify-center"
          >
            <span className="bg-primary/40 absolute inline-flex size-full animate-ping rounded-full motion-reduce:hidden" />
            <span className="bg-primary relative inline-flex size-2.5 rounded-full" />
          </span>

          <div className="min-w-0">
            <p className="text-text-primary truncate text-sm font-semibold">{order.kitchenName}</p>
            <p className="text-text-secondary truncate text-xs">{statusText}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button asChild size="md" variant="primary" className="px-3">
            <Link href={routes.customer.orderDetail(order.id)}>
              <span>Track</span>
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </Button>
          <Button
            type="button"
            size="md"
            variant="ghost"
            aria-label="Dismiss active order tracker"
            onClick={handleDismiss}
            className="min-w-[var(--control-hit-size)] px-0"
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        </div>
      </div>
    </aside>
  );
}
