// src/features/cart/global-cart-drawer.tsx
// Global interactive cart drawer rendering Vaul BottomSheet on mobile (< md) and Dialog on desktop.
"use client";

import dynamic from "next/dynamic";

import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui";
import { routes } from "@/config/routes";
import { useIsBelowMdViewport, useSessionCartSummary } from "@/lib/cart/session-cart";

const CartDrawerBody = dynamic(
  () => import("@/features/cart/cart-drawer-body").then((mod) => mod.CartDrawerBody),
  { ssr: false, loading: () => null }
);

export interface GlobalCartDrawerProps {
  /** Controlled open state. */
  readonly open: boolean;
  /** Callback invoked when drawer open state changes. */
  readonly onOpenChange: (open: boolean) => void;
  /** Optional explicit item count fallback when controlled props override sessionStorage. */
  readonly fallbackCount?: number | undefined;
  /** Optional explicit checkout href paired with `fallbackCount`. */
  readonly fallbackCheckoutHref?: string | undefined;
}

/**
 * Global cart drawer accessible from the sticky header across every marketplace route.
 */
export function GlobalCartDrawer({
  open,
  onOpenChange,
  fallbackCount,
  fallbackCheckoutHref,
}: GlobalCartDrawerProps) {
  const isMobile = useIsBelowMdViewport();
  const summary = useSessionCartSummary();

  if (!open) return null;

  const effectiveCount = summary.itemCount > 0 ? summary.itemCount : (fallbackCount ?? 0);
  const resolvedCheckoutHref =
    summary.checkoutHref ?? fallbackCheckoutHref ?? routes.customer.checkout;
  const description =
    effectiveCount > 0
      ? "Review selected dishes, adjust portions, or proceed to checkout."
      : "Your tiffin box is currently empty.";

  if (isMobile) {
    return (
      <BottomSheet open={open} onOpenChange={onOpenChange}>
        <BottomSheetContent data-testid="global-cart-drawer">
          <BottomSheetHeader>
            <BottomSheetTitle>Your Tiffin Box</BottomSheetTitle>
            <BottomSheetDescription>{description}</BottomSheetDescription>
          </BottomSheetHeader>
          <CartDrawerBody
            summary={summary}
            effectiveCount={effectiveCount}
            resolvedCheckoutHref={resolvedCheckoutHref}
            onClose={() => onOpenChange(false)}
          />
        </BottomSheetContent>
      </BottomSheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="global-cart-drawer"
        className="top-0 right-0 bottom-0 left-auto flex h-dvh w-full max-w-md translate-x-0 translate-y-0 flex-col rounded-none rounded-l-[var(--card-radius)] border-y-0 border-r-0"
      >
        <DialogHeader className="shrink-0">
          <DialogTitle>Your Tiffin Box</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <CartDrawerBody
          summary={summary}
          effectiveCount={effectiveCount}
          resolvedCheckoutHref={resolvedCheckoutHref}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
