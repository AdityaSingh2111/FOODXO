// src/features/partner/partner-diet-selector.tsx
// Accessible Pure Veg vs Mixed kitchen classification selector for partner onboarding Step 1.
"use client";

import { Leaf, UtensilsCrossed } from "lucide-react";

import { cn } from "@/lib/utils/cn";

export interface PartnerDietSelectorProps {
  readonly isPureVeg: boolean;
  readonly onChange: (isPureVeg: boolean) => void;
}

/** Accessible radio group selecting 100% Pure Veg vs Mixed (Veg & Non-Veg) kitchen status. */
export function PartnerDietSelector({ isPureVeg, onChange }: PartnerDietSelectorProps) {
  const radioBtnClass = (active: boolean, activeStyle: string) =>
    cn(
      "focus-visible:outline-focus-ring flex min-h-[var(--control-hit-size)] cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] border px-3.5 py-2.5 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
      active
        ? activeStyle
        : "border-border-subtle bg-surface text-text-primary hover:bg-surface-muted"
    );

  return (
    <div className="space-y-2">
      <span id="partner-diet-mode-label" className="text-text-primary block text-sm font-medium">
        Kitchen dietary classification
      </span>
      <div
        role="radiogroup"
        aria-labelledby="partner-diet-mode-label"
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
      >
        <button
          type="button"
          role="radio"
          aria-checked={isPureVeg}
          onClick={() => onChange(true)}
          className={radioBtnClass(
            isPureVeg,
            "border-success bg-success-bg text-success font-semibold"
          )}
        >
          <Leaf aria-hidden="true" className="size-4 shrink-0" />
          <span>100% Pure Veg Kitchen</span>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={!isPureVeg}
          onClick={() => onChange(false)}
          className={radioBtnClass(
            !isPureVeg,
            "border-primary bg-primary-subtle text-primary font-semibold"
          )}
        >
          <UtensilsCrossed aria-hidden="true" className="size-4 shrink-0" />
          <span>Mixed (Veg &amp; Non-Veg)</span>
        </button>
      </div>
      <p className="text-text-secondary text-xs">
        Only 100% Pure Veg kitchens appear when customers turn on Pure Veg Mode.
      </p>
    </div>
  );
}
