// src/features/navigation/veg-mode-toggle.tsx
// Accessible 44px+ header Pure Veg Mode switch syncing persisted preference with SSR discovery routes.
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
 * Zomato-style global Pure Veg Mode pill toggle (`role="switch"`) with semantic success
 * highlight and instant SSR refresh across discovery pages.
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
      data-testid="veg-mode-toggle"
      onClick={handleToggle}
      className={cn(
        "focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--badge-radius)] border px-2.5 text-xs whitespace-nowrap shadow-xs transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-3 sm:text-sm",
        vegMode
          ? "bg-success/15 border-success text-success font-semibold"
          : "border-border bg-bg/90 text-text-secondary hover:bg-surface-muted hover:text-text-primary font-medium"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "bg-bg inline-flex size-3.5 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border-[1.5px]",
          vegMode ? "border-success" : "border-text-tertiary"
        )}
      >
        <span
          className={cn("size-1.5 rounded-full", vegMode ? "bg-success" : "bg-text-tertiary")}
        />
      </span>
      <span>Veg Mode</span>
    </button>
  );
}
