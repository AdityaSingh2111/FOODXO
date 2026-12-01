// src/components/ui/button.tsx
// Accessible button primitive supporting semantic variants, mobile-first touch sizes,
// loading feedback, and polymorphic rendering via Radix Slot.
"use client";

import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils/cn";

import type { VariantProps } from "class-variance-authority";

/**
 * CVA style definitions for `Button` variants and touch-target sizes.
 */
export const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 rounded-[var(--btn-radius)] font-sans font-semibold",
    "transition-transform duration-100 ease-[var(--ease-standard)] active:scale-[0.97] motion-reduce:transform-none motion-reduce:active:scale-100",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
    "disabled:pointer-events-none disabled:opacity-50",
    "aria-disabled:pointer-events-none aria-disabled:opacity-50",
    "select-none whitespace-nowrap",
  ].join(" "),
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-fg hover:bg-primary-hover active:bg-primary-active",
        secondary:
          "border border-border-subtle bg-surface-muted text-text-primary hover:bg-border-subtle",
        outline:
          "border border-border-control bg-bg text-text-primary hover:bg-surface active:bg-surface-muted",
        ghost: "bg-transparent text-text-primary hover:bg-surface-muted",
        destructive: "bg-error text-primary-fg hover:opacity-90",
      },
      size: {
        sm: "min-h-[var(--btn-height-sm)] px-3 text-sm",
        md: "min-h-[var(--btn-height-md)] px-4 text-sm",
        lg: "min-h-[var(--btn-height-lg)] px-5 text-base",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends React.ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  /** Render the button styles onto a single child element (e.g., Next.js `Link`). */
  asChild?: boolean | undefined;
  /** Disables interaction and exposes `aria-busy="true"` while an async action runs. */
  isLoading?: boolean | undefined;
}

/**
 * Shared accessible button supporting 5 semantic variants, mobile-first 44px/48px touch sizes,
 * polymorphic `asChild` composition, and non-interactive `isLoading` state.
 */
export function Button({
  className,
  variant,
  size,
  asChild = false,
  isLoading = false,
  disabled = false,
  type = "button",
  onClick,
  children,
  ...props
}: ButtonProps) {
  const isDisabled = disabled || isLoading;
  const classes = cn(buttonVariants({ variant, size }), className);

  function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    // Prevent activation for slotted links/anchors when disabled or loading.
    if (isDisabled) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onClick?.(event);
  }

  if (asChild) {
    // Slot requires a single child element; omit inline spinner element to preserve slot invariance.
    return (
      <Slot
        className={classes}
        aria-disabled={isDisabled || undefined}
        aria-busy={isLoading ? true : undefined}
        data-disabled={isDisabled ? "" : undefined}
        onClick={handleClick}
        {...props}
      >
        {children}
      </Slot>
    );
  }

  return (
    <button
      type={type}
      className={classes}
      disabled={isDisabled}
      aria-busy={isLoading ? true : undefined}
      onClick={handleClick}
      {...props}
    >
      {isLoading ? (
        <Loader2
          className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : null}
      {children}
    </button>
  );
}
