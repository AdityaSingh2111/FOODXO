// src/features/discovery/veg-mode-banner.tsx
// Dismissible active-state Pure Veg Mode status banner rendered on /kitchens discovery.
"use client";

import { Leaf, X } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui";
import { setVegMode, useVegMode } from "@/lib/preferences/veg-mode";

export interface VegModeBannerProps {
  /** Initial SSR Pure Veg state read from cookie. */
  readonly initialVegMode: boolean;
}

/** Displays an inline Pure Veg filter banner with a 1-tap clear action on `/kitchens`. */
export function VegModeBanner({ initialVegMode }: VegModeBannerProps) {
  const router = useRouter();
  const vegMode = useVegMode(initialVegMode);

  if (!vegMode) {
    return null;
  }

  return (
    <div
      role="status"
      data-testid="veg-mode-banner"
      className="border-success/35 bg-success-bg flex flex-wrap items-center justify-between gap-3 rounded-[var(--card-radius)] border px-4 py-3"
    >
      <div className="text-success flex items-center gap-2 text-sm font-medium">
        <Leaf aria-hidden="true" className="size-4 shrink-0" />
        <span>Pure Veg Mode active — showing 100% vegetarian kitchens only</span>
      </div>

      <Button
        type="button"
        variant="outline"
        size="md"
        onClick={() => {
          setVegMode(false);
          router.refresh();
        }}
        className="border-success/40 text-success hover:bg-success/10 shrink-0 gap-1.5"
      >
        <X aria-hidden="true" className="size-4" />
        <span>Turn off</span>
      </Button>
    </div>
  );
}
