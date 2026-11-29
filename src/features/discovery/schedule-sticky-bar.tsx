// src/features/discovery/schedule-sticky-bar.tsx
// Elevated sticky bottom cart summary bar for published meal schedules with 44px+ checkout CTA.
"use client";

import Link from "next/link";

import { MoneyDisplay } from "@/components/patterns";
import { Button } from "@/components/ui";
import { formatInrFromPaise } from "@/lib/utils/money";

export interface ScheduleStickyBarProps {
  /** Total portions chosen in the currently selected meal schedule. */
  readonly selectedCount: number;
  /** Food subtotal in integer paise. */
  readonly subtotalPaise: number;
  /** Minimum order subtotal threshold from runtime_configs. */
  readonly minOrderPaise: number;
  /** True when slot cutoff is active, kitchen is accepting, and subtotal meets minimum. */
  readonly canProceed: boolean;
  /** Serialised checkout route URL carrying kitchen, schedule, and item quantities. */
  readonly checkoutHref: string;
}

/**
 * Sticky order bar surfacing selected count, tabular INR total, and checkout handoff CTA.
 */
export function ScheduleStickyBar({
  selectedCount,
  subtotalPaise,
  minOrderPaise,
  canProceed,
  checkoutHref,
}: ScheduleStickyBarProps) {
  if (selectedCount <= 0) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Order summary bar"
      className="border-border-subtle bg-surface-overlay/95 sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-[var(--z-sticky)] flex flex-wrap items-center justify-between gap-3 rounded-[var(--card-radius)] border p-4 shadow-lg backdrop-blur-sm lg:bottom-4"
    >
      <div className="space-y-0.5">
        <p className="text-text-primary text-sm font-semibold">
          {selectedCount === 1 ? "1 item selected" : `${selectedCount} items selected`} ·{" "}
          <MoneyDisplay amountPaise={subtotalPaise} size="md" />
        </p>
        {subtotalPaise < minOrderPaise ? (
          <p className="text-warning text-xs font-medium">
            Minimum food order is {formatInrFromPaise(minOrderPaise)}
          </p>
        ) : (
          <p className="text-text-secondary text-xs">
            Packaging, delivery fee &amp; verified totals calculated at checkout.
          </p>
        )}
      </div>

      {canProceed ? (
        <Button asChild size="lg">
          <Link href={checkoutHref}>Proceed to checkout</Link>
        </Button>
      ) : (
        <Button type="button" size="lg" disabled>
          Proceed to checkout
        </Button>
      )}
    </div>
  );
}
