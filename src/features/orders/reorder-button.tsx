// src/features/orders/reorder-button.tsx
// 1-tap Order Again CTA saving a reorder intent to sessionStorage before navigating to kitchen menu.
"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui";
import { routes } from "@/config/routes";
import { saveReorderIntent } from "@/lib/cart/session-cart";

import type { ReorderIntentItem } from "@/lib/cart/session-cart";

export interface ReorderButtonProps {
  /** Verified kitchen slug receiving the reordered bag. */
  readonly kitchenSlug: string;
  /** Snapshot dish items from the prior order. */
  readonly items: readonly ReorderIntentItem[];
  /** Button visual style variant. */
  readonly variant?: "primary" | "outline" | "secondary" | "ghost" | undefined;
  /** Optional class override. */
  readonly className?: string | undefined;
}

/**
 * One-tap reorder trigger that persists snapshot items into `sessionStorage` and routes
 * directly to the kitchen storefront with `?reorder=1`.
 */
export function ReorderButton({
  kitchenSlug,
  items,
  variant = "primary",
  className,
}: ReorderButtonProps) {
  const router = useRouter();

  function handleReorder() {
    saveReorderIntent({
      kitchenSlug,
      items,
      createdAt: Date.now(),
    });
    router.push(`${routes.public.kitchen(kitchenSlug)}?reorder=1`);
  }

  return (
    <Button
      type="button"
      size="md"
      variant={variant}
      disabled={items.length === 0 || !kitchenSlug.trim()}
      onClick={handleReorder}
      className={className}
    >
      <RotateCcw aria-hidden="true" className="size-4" />
      <span>Order Again</span>
    </Button>
  );
}
