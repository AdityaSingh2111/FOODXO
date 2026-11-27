// src/components/ui/switch.tsx
// Accessible Radix switch primitive for immediate state toggles (e.g., Chef availability).
"use client";

import * as SwitchPrimitive from "@radix-ui/react-switch";

import { cn } from "@/lib/utils/cn";

export type SwitchProps = React.ComponentProps<typeof SwitchPrimitive.Root>;

/**
 * Shared immediate toggle switch backed by `@radix-ui/react-switch`.
 * Expands the vertical hit area to 44px while preserving a compact 44px × 24px visual track.
 */
export function Switch({ className, ...props }: SwitchProps) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "peer border-border-control bg-surface-muted relative inline-flex h-[var(--switch-height)] w-[var(--switch-width)] shrink-0 cursor-pointer items-center rounded-full border p-0.5",
        // Expand vertical touch area to 44px minimum target height.
        "after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-['']",
        "transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
        "data-[state=checked]:border-primary data-[state=checked]:bg-primary",
        "focus-visible:outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "pointer-events-none block size-4.5 rounded-full shadow-xs",
          "transition-transform duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
          "data-[state=unchecked]:bg-text-secondary data-[state=unchecked]:translate-x-0",
          "data-[state=checked]:bg-primary-fg data-[state=checked]:translate-x-5"
        )}
      />
    </SwitchPrimitive.Root>
  );
}
