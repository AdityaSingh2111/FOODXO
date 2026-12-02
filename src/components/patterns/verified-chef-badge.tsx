// src/components/patterns/verified-chef-badge.tsx
// Accessible emerald trust badge rendering the brand Verified Chef pill only after Admin verification.
import { ShieldCheck } from "lucide-react";

import { brandConfig } from "@/config/brand";
import { cn } from "@/lib/utils/cn";

export interface VerifiedChefBadgeProps {
  /** Compact `sm` badge renders `"Verified Chef"` for 360px cards; `md` renders full brand label. */
  readonly size?: "sm" | "md" | undefined;
  readonly className?: string | undefined;
}

/**
 * Semantic trust pill displayed publicly only when `kitchens.is_verified_chef` is `true`.
 */
export function VerifiedChefBadge({ size = "md", className }: VerifiedChefBadgeProps) {
  const fullLabel = `${brandConfig.name} Verified Chef`;
  const isCompact = size === "sm";

  return (
    <span
      aria-label={fullLabel}
      title={fullLabel}
      className={cn(
        "border-success/30 bg-success-bg text-success inline-flex shrink-0 items-center rounded-[var(--badge-radius)] border font-semibold whitespace-nowrap",
        isCompact
          ? "gap-1 px-2 py-0.5 text-[11px] leading-4"
          : "gap-1.5 px-2.5 py-0.5 text-xs leading-5",
        className
      )}
    >
      <ShieldCheck
        aria-hidden="true"
        className={cn("shrink-0", isCompact ? "size-3" : "size-3.5")}
      />
      <span>{isCompact ? "Verified Chef" : fullLabel}</span>
    </span>
  );
}
