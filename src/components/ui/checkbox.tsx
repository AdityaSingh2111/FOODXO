// src/components/ui/checkbox.tsx
// Accessible Radix checkbox primitive with 44px mobile touch hit-area expansion.
"use client";

import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils/cn";

export type CheckboxProps = React.ComponentProps<typeof CheckboxPrimitive.Root>;

/**
 * Shared accessible checkbox backed by `@radix-ui/react-checkbox`.
 * Uses a pseudo-element hit-area expansion so the interactive target meets 44px × 44px
 * while keeping the visual 20px × 20px control box crisp alongside form labels.
 */
export function Checkbox({ className, ...props }: CheckboxProps) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        "peer border-border-control bg-bg text-primary-fg relative inline-flex size-5 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border",
        // Expand interactive pointer/touch hit target to 44px × 44px without distorting layout.
        "after:absolute after:-inset-3 after:content-['']",
        "transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
        "data-[state=checked]:border-primary data-[state=checked]:bg-primary",
        "data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary",
        "focus-visible:outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center text-current">
        <Check className="size-3.5 stroke-[2.5]" aria-hidden="true" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}
