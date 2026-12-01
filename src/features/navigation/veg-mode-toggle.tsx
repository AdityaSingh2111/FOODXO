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
        "focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] min-w-[var(--control-hit-size)] shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[var(--radius-control)] border px-1.5 py-1 shadow-xs transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none lg:flex-row lg:gap-1.5 lg:rounded-[var(--badge-radius)] lg:px-2.5 lg:py-0",
        vegMode
          ? "border-success bg-success-bg text-success"
          : "border-border bg-surface text-text-primary hover:bg-surface-muted"
      )}
    >
      <span
        aria-hidden="true"
        className="border-success bg-bg hidden size-3.5 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border-[1.5px] lg:inline-flex"
      >
        <span className="bg-success size-1.5 rounded-full" />
      </span>

      <span
        aria-hidden="true"
        className="order-2 text-[9px] leading-none font-bold tracking-wider uppercase lg:order-none lg:text-xs lg:tracking-wide"
      >
        VEG
      </span>

      <span
        aria-hidden="true"
        className={cn(
          "relative order-1 inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors duration-[var(--duration-fast)] motion-reduce:transition-none lg:order-none lg:h-5 lg:w-9",
          vegMode ? "bg-success" : "bg-border"
        )}
      >
        <span
          className={cn(
            "bg-primary-fg size-3 rounded-full shadow-xs transition-transform duration-[var(--duration-fast)] motion-reduce:transition-none lg:size-4",
            vegMode ? "translate-x-3 lg:translate-x-4" : "translate-x-0"
          )}
        />
      </span>
    </button>
  );
}
