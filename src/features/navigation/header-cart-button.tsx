// src/features/navigation/header-cart-button.tsx
// Desktop header Cart pill trigger with tabular live count badge and bump animation.
"use client";

import { ShoppingBag } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

export interface HeaderCartButtonProps {
  readonly count: number;
  readonly bumpKey: number;
  readonly open: boolean;
  readonly collapsed?: boolean | undefined;
  readonly onClick: () => void;
}

/**
 * Desktop (`>= lg`) header cart trigger opening `GlobalCartDrawer`. Hidden below `lg` because
 * mobile uses `MobileFloatingCartBar` for sticky cart access.
 */
export function HeaderCartButton({
  count,
  bumpKey,
  open,
  collapsed = false,
  onClick,
}: HeaderCartButtonProps) {
  const label = count > 0 ? `Cart (${count} ${count === 1 ? "item" : "items"})` : "Cart (empty)";

  return (
    <Button
      type="button"
      variant={count > 0 ? "primary" : "secondary"}
      size="md"
      onClick={onClick}
      tabIndex={collapsed ? -1 : undefined}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-testid="header-cart-button"
      aria-label={label}
      className="hidden min-w-[var(--control-hit-size)] gap-1.5 rounded-[var(--badge-radius)] px-3 lg:inline-flex"
    >
      <ShoppingBag aria-hidden="true" className="size-4 shrink-0" />
      <span>Cart</span>
      <span
        key={bumpKey}
        data-testid="header-cart-badge"
        aria-hidden="true"
        className={cn(
          "tabular-nums-currency inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold",
          count > 0 ? "bg-bg text-primary" : "bg-border-subtle text-text-primary",
          bumpKey > 0 && "cart-badge-bump"
        )}
      >
        {count}
      </span>
    </Button>
  );
}
