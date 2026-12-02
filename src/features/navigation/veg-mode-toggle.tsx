// src/features/navigation/veg-mode-toggle.tsx
// Tactile Zomato-style 44px+ sliding Pure Veg Mode switch with auto-dismissing status feedback toast.
"use client";

import { Leaf } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { routes } from "@/config/routes";
import { setVegMode, useVegMode } from "@/lib/preferences/veg-mode";
import { cn } from "@/lib/utils/cn";

export interface VegModeToggleProps {
  /** Optional SSR-resolved initial Pure Veg state preventing first-paint flash. */
  readonly initialVegMode?: boolean | undefined;
  /** Optional callback fired alongside `router.refresh()` when toggled. */
  readonly onVegModeChange?: ((enabled: boolean) => void) | undefined;
}

const FEEDBACK_AUTO_DISMISS_MS = 2000;

function syncDirectoryVegParam(enabled: boolean): string | null {
  if (typeof window === "undefined" || window.location.pathname !== routes.public.kitchens) {
    return null;
  }
  const params = new URLSearchParams(window.location.search);
  if (enabled) {
    params.set("veg", "1");
    if (params.get("diet") === "pure_veg") {
      params.delete("diet");
    }
  } else {
    params.delete("veg");
    if (params.get("diet") === "pure_veg") {
      params.delete("diet");
    }
  }
  const qs = params.toString();
  return qs ? `${routes.public.kitchens}?${qs}` : routes.public.kitchens;
}

/**
 * Tactile Zomato-style sliding Pure Veg Mode switch (`role="switch"`) pairing an FSSAI green
 * indicator and `VEG` label with an auto-dismissing (`2000ms`) non-blocking status toast.
 */
export function VegModeToggle({ initialVegMode = false, onVegModeChange }: VegModeToggleProps) {
  const router = useRouter();
  const vegMode = useVegMode(initialVegMode);
  const [feedbackState, setFeedbackState] = useState<"on" | "off" | null>(null);
  const dismissTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
      }
    };
  }, []);

  function handleToggle() {
    const next = !vegMode;
    setVegMode(next);
    onVegModeChange?.(next);

    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
    }
    setFeedbackState(next ? "on" : "off");
    dismissTimerRef.current = window.setTimeout(() => {
      setFeedbackState(null);
      dismissTimerRef.current = null;
    }, FEEDBACK_AUTO_DISMISS_MS);

    const directoryUrl = syncDirectoryVegParam(next);
    if (directoryUrl && typeof router.replace === "function") {
      router.replace(directoryUrl, { scroll: false });
    }
    router.refresh();
  }

  return (
    <>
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

      {feedbackState !== null ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="veg-mode-feedback"
          className="pointer-events-none absolute inset-x-3 top-full z-[var(--z-toast)] mt-2 flex justify-center sm:inset-x-auto sm:right-6 lg:right-8"
        >
          <div className="dropdown-enter bg-info text-primary-fg border-border-subtle/20 inline-flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-[var(--badge-radius)] border px-3.5 py-2 text-xs leading-snug font-semibold shadow-[var(--shadow-md)]">
            {feedbackState === "on" ? (
              <span
                aria-hidden="true"
                className="bg-success text-primary-fg inline-flex size-4 shrink-0 items-center justify-center rounded-full"
              >
                <Leaf className="size-2.5" />
              </span>
            ) : (
              <span
                aria-hidden="true"
                className="bg-text-tertiary inline-block size-2 shrink-0 rounded-full"
              />
            )}
            <span>
              {feedbackState === "on"
                ? "Pure Veg Mode ON · Showing 100% vegetarian kitchens"
                : "Veg Mode OFF · Showing all dishes"}
            </span>
          </div>
        </div>
      ) : null}
    </>
  );
}
