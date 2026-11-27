// src/components/ui/status-indicator.tsx
// Domain-agnostic status pill combining semantic token colours with a text label and dot/icon.
import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils/cn";

import type { VariantProps } from "class-variance-authority";

/**
 * CVA style definitions for `StatusIndicator` tones mapped to WCAG AA semantic tokens.
 */
export const statusIndicatorVariants = cva(
  "inline-flex items-center gap-1.5 rounded-[var(--badge-radius)] border px-2.5 py-0.5 font-sans text-xs font-medium leading-5 whitespace-nowrap",
  {
    variants: {
      tone: {
        neutral: "border-border-subtle bg-surface text-text-secondary",
        success: "border-success/25 bg-success-bg text-success",
        warning: "border-warning/25 bg-warning-bg text-warning",
        danger: "border-error/25 bg-error-bg text-error",
        info: "border-border-control/40 bg-info-bg text-info",
        accent: "border-primary/25 bg-primary-subtle text-primary",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  }
);

const STATUS_DOT_TONE_CLASSES = {
  neutral: "bg-text-secondary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-error",
  info: "bg-info",
  accent: "bg-primary",
} as const;

export interface StatusIndicatorProps
  extends
    Omit<React.ComponentProps<"span">, "children">,
    VariantProps<typeof statusIndicatorVariants> {
  /** Visible status label text; ensures colour is never the sole status indicator. */
  label: string;
  /** Renders a decorative status dot when no custom `icon` is provided. */
  dot?: boolean | undefined;
  /** Optional custom icon rendered ahead of `label`. */
  icon?: React.ReactNode | undefined;
}

/**
 * Reusable accessible status indicator pill.
 * Always pairs an explicit `label` with either a status dot or icon.
 */
export function StatusIndicator({
  label,
  tone = "neutral",
  dot = true,
  icon,
  className,
  ...props
}: StatusIndicatorProps) {
  const resolvedTone = tone ?? "neutral";

  return (
    <span className={cn(statusIndicatorVariants({ tone: resolvedTone }), className)} {...props}>
      {icon ? (
        <span aria-hidden="true" className="inline-flex shrink-0 items-center">
          {icon}
        </span>
      ) : dot ? (
        <span
          aria-hidden="true"
          className={cn("size-1.5 shrink-0 rounded-full", STATUS_DOT_TONE_CLASSES[resolvedTone])}
        />
      ) : null}
      <span>{label}</span>
    </span>
  );
}
