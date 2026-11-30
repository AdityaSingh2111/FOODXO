// src/features/navigation/veg-mode-toggle.tsx
// Tactile Zomato-style 44px+ sliding Pure Veg Mode switch syncing preference with SSR discovery routes.
"use client";

import { useRouter } from "next/navigation";

import { setVegMode, useVegMode } from "@/lib/preferences/veg-mode";
import { cn } from "@/lib/utils/cn";

export interface VegModeToggleProps {
  /** Optional SSR-resolved initial Pure Veg state preventing first-paint flash. */
  readonly initialVegMode?: boolean | undefined;
  /** Optional callback fired alongside `router.refresh()` when toggled. */
  readonly onVegModeChange?: ((enabled: boolean) => void) | undefined;
}

/**
 * Tactile Zomato-style sliding Pure Veg Mode switch (`role="switch"`) pairing an FSSAI green
 * indicator and `VEG` label with an animated track/thumb and instant SSR refresh.
 */
export function VegModeToggle({ initialVegMode = false, onVegModeChange }: VegModeToggleProps) {
  const router = useRouter();
  const vegMode = useVegMode(initialVegMode);

  function handleToggle() {
    const next = !vegMode;
    setVegMode(next);
    onVegModeChange?.(next);
    router.refresh();
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={vegMode}
      aria-label="Veg Mode"
      data-testid="veg-mode-toggle"
      onClick={handleToggle}
      className={cn(
        "focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--badge-radius)] border px-2.5 shadow-xs transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none",
        vegMode
          ? "border-success bg-success-bg text-success"
          : "border-border bg-bg text-text-primary hover:bg-surface-muted"
      )}
    >
      <span
        aria-hidden="true"
        className="border-success bg-bg inline-flex size-3.5 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border-[1.5px]"
      >
        <span className="bg-success size-1.5 rounded-full" />
      </span>

      <span aria-hidden="true" className="text-xs font-bold tracking-wide">
        VEG
      </span>

      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors duration-[var(--duration-fast)] motion-reduce:transition-none",
          vegMode ? "bg-success" : "bg-border"
        )}
      >
        <span
          className={cn(
            "bg-primary-fg size-4 rounded-full shadow-xs transition-transform duration-[var(--duration-fast)] motion-reduce:transition-none",
            vegMode ? "translate-x-4" : "translate-x-0"
          )}
        />
      </span>
    </button>
  );
}
