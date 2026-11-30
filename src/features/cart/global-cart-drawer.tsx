// src/features/cart/global-cart-drawer.tsx
// Global interactive cart drawer rendering Vaul BottomSheet on mobile (< md) and Dialog on desktop.
"use client";

import { ArrowRight, Minus, Plus, ShoppingBag, Store, Trash2 } from "lucide-react";
import Link from "next/link";

import { DietaryMark, MoneyDisplay } from "@/components/patterns";
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
} from "@/components/ui";
import { routes } from "@/config/routes";
import {
  adjustSessionCartItemQuantity,
  clearSessionCart,
  useIsBelowMdViewport,
  useSessionCartSummary,
} from "@/lib/cart/session-cart";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { SessionCartSummary } from "@/lib/cart/session-cart";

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

interface CartDrawerBodyProps {
  readonly summary: SessionCartSummary;
  readonly effectiveCount: number;
  readonly resolvedCheckoutHref: string;
  readonly onClose: () => void;
}

function CartDrawerBody({
  summary,
  effectiveCount,
  resolvedCheckoutHref,
  onClose,
}: CartDrawerBodyProps) {
  if (effectiveCount <= 0) {
    return (
      <EmptyState
        icon={<ShoppingBag aria-hidden="true" className="size-5" />}
        title="Your tiffin box is empty — pick fresh homestyle meals or a daily tiffin plan"
        description="Explore verified home kitchens for fresh lunch, dinner, and weekly tiffin plans."
        action={
          <Button asChild size="md">
            <Link href={routes.public.kitchens} onClick={onClose}>
              Browse Kitchens
            </Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      {summary.kitchenSlug ? (
        <div className="border-border-subtle flex items-center justify-between gap-2 border-b pb-3">
          <div className="min-w-0">
            <p className="font-display text-text-primary truncate text-sm font-semibold">
              {summary.kitchenName ?? "Selected kitchen"}
            </p>
            {summary.scheduleLabel ? (
              <p className="text-text-secondary truncate text-xs">{summary.scheduleLabel}</p>
            ) : null}
          </div>
          <Link
            href={routes.public.kitchen(summary.kitchenSlug)}
            onClick={onClose}
            className="text-primary hover:bg-primary-subtle focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <Store aria-hidden="true" className="size-3.5" />
            <span>Kitchen menu</span>
          </Link>
        </div>
      ) : null}

      {summary.items.length > 0 ? (
        <ul
          aria-label="Cart items"
          className="divide-border-subtle flex-1 divide-y overflow-y-auto"
        >
          {summary.items.map((item) => (
            <li
              key={item.menuScheduleItemId}
              className="flex items-center justify-between gap-3 py-3"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <DietaryMark dietaryType={item.dietaryType} showLabel={false} size="sm" />
                  <span className="text-text-primary truncate text-sm font-medium">
                    {item.name}
                  </span>
                </div>
                <p className="tabular-nums-currency text-text-secondary text-xs">
                  {formatInrFromPaise(item.unitPricePaise)} × {item.quantity} ·{" "}
                  <span className="text-text-primary font-semibold">
                    {formatInrFromPaise(item.unitPricePaise * item.quantity)}
                  </span>
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={() => adjustSessionCartItemQuantity(item.menuScheduleItemId, -1)}
                  aria-label={`Decrease quantity for ${item.name}`}
                  className="min-w-[var(--control-hit-size)] px-0"
                >
                  <Minus aria-hidden="true" className="size-4" />
                </Button>
                <span
                  aria-label={`${item.name} cart quantity`}
                  className="tabular-nums-currency text-text-primary min-w-6 text-center text-sm font-semibold"
                >
                  {item.quantity}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  disabled={item.quantity >= item.maxAllowed}
                  onClick={() => adjustSessionCartItemQuantity(item.menuScheduleItemId, 1)}
                  aria-label={`Increase quantity for ${item.name}`}
                  className="min-w-[var(--control-hit-size)] px-0"
                >
                  <Plus aria-hidden="true" className="size-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-text-secondary text-sm">
          {effectiveCount} {effectiveCount === 1 ? "item" : "items"} ready for checkout.
        </p>
      )}

      <div className="border-border-subtle mt-auto space-y-3 border-t pt-3">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-text-secondary font-medium">
            Subtotal ({effectiveCount} {effectiveCount === 1 ? "item" : "items"})
          </span>
          <MoneyDisplay amountPaise={summary.subtotalPaise} size="lg" />
        </div>

        <div className="flex flex-col gap-2">
          <Button asChild size="lg" className="w-full gap-2">
            <Link href={resolvedCheckoutHref} onClick={onClose}>
              <span>Proceed to Checkout</span>
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() => clearSessionCart()}
            className="text-text-secondary hover:text-error w-full gap-1.5"
          >
            <Trash2 aria-hidden="true" className="size-4" />
            <span>Clear bag</span>
          </Button>
        </div>
      </div>
    </div>
  );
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
