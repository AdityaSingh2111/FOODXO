// src/components/ui/badge.tsx
// Non-interactive tag pill primitive for dietary markers, categories, and metadata.
import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils/cn";

import type { VariantProps } from "class-variance-authority";

/**
 * CVA style definitions for semantic `Badge` tones.
 */
export const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-[var(--badge-radius)] border px-2.5 py-0.5 font-sans text-xs font-medium leading-5 whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral: "border-border-subtle bg-surface text-text-secondary",
        success: "border-success/25 bg-success-bg text-success",
        warning: "border-warning/25 bg-warning-bg text-warning",
        danger: "border-error/25 bg-error-bg text-error",
        info: "border-border-control/40 bg-info-bg text-info",
        accent: "border-primary/25 bg-primary-subtle text-primary",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.ComponentProps<"span">, VariantProps<typeof badgeVariants> {}

/**
 * Compact semantic pill for dietary attributes, meal categories, and static labels.
 */
export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
