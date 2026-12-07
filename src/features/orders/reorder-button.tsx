// src/features/orders/reorder-button.tsx
// 1-tap Order Again CTA verifying live stock/vacations via API when `orderId` is given or using session intent.
"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { routes } from "@/config/routes";
import { saveReorderIntent } from "@/lib/cart/session-cart";

import type { ReorderIntentItem } from "@/lib/cart/session-cart";
import type { BuiltReorderCartResult } from "@/lib/domain/growth.types";

export interface ReorderButtonProps {
  /** Optional delivered/past order ID enabling live stock + chef-vacation verification before checkout. */
  readonly orderId?: string | undefined;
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
 * One-tap reorder trigger that verifies live kitchen availability & portion stock when `orderId`
 * is present (falling back cleanly to session reorder handoff otherwise).
 */
export function ReorderButton({
  orderId,
  kitchenSlug,
  items,
  variant = "primary",
  className,
}: ReorderButtonProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function handleReorder() {
    if (!orderId) {
      saveReorderIntent({ kitchenSlug, items, createdAt: Date.now() });
      router.push(`${routes.public.kitchen(kitchenSlug)}?reorder=1`);
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(routes.api.orderReorder(orderId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const errPayload = (await res.json().catch(() => null)) as { error?: string } | null;
        toast.error(errPayload?.error ?? "Unable to reorder this meal right now.");
        return;
      }
      const data = (await res.json()) as BuiltReorderCartResult;
      if (data.unavailableItemNames.length > 0) {
        toast.info(
          `Unavailable today: ${data.unavailableItemNames.join(", ")}. Added available items.`
        );
      }
      saveReorderIntent({
        kitchenSlug: data.kitchenSlug,
        items: data.availableItems.map((entry) => ({
          menuItemId: entry.menuItemId,
          name: entry.name,
          quantity: entry.quantity,
        })),
        createdAt: Date.now(),
      });
      router.push(data.checkoutHref);
    } catch {
      toast.error("Unable to verify live menu stock. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      size="md"
      variant={variant}
      isLoading={busy}
      loadingText="Checking stock..."
      disabled={busy || items.length === 0 || !kitchenSlug.trim()}
      onClick={() => void handleReorder()}
      className={className}
    >
      <RotateCcw aria-hidden="true" className="size-4" />
      <span>Order Again</span>
    </Button>
  );
}
