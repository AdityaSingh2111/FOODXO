// src/components/ui/button.tsx
// Accessible button primitive supporting semantic variants, mobile-first touch sizes,
// loading feedback, and polymorphic rendering via Radix Slot.
"use client";

import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils/cn";

import type { VariantProps } from "class-variance-authority";

/**
 * CVA style definitions for `Button` variants and touch-target sizes.
 */
export const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 rounded-[var(--btn-radius)] font-sans font-semibold",
    "transition-transform duration-150 ease-[var(--ease-standard)] active:scale-[0.97] motion-reduce:transform-none motion-reduce:active:scale-100",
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
  /** Alias for `isLoading` to support uniform loading props across primitives. */
  loading?: boolean | undefined;
  /** Optional text rendered beside the spinner while the button is busy. */
  loadingText?: string | undefined;
  /** Synchronously locks async `onClick` Promises to prevent double-clicks (defaults to `true`). */
  preventDoubleClick?: boolean | undefined;
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  if ((typeof value !== "object" && typeof value !== "function") || value === null) {
    return false;
  }
  // Narrowed non-null object/function safely checked for a callable `.then` property.
  const maybeThenable = value as { readonly then?: unknown };
  return typeof maybeThenable.then === "function";
}

/**
 * Shared accessible button supporting 5 semantic variants, mobile-first 44px/48px touch sizes,
 * polymorphic `asChild` composition, synchronous async double-click locking, and loading states.
 */
export function Button({
  className,
  variant,
  size,
  asChild = false,
  isLoading = false,
  loading = false,
  loadingText,
  preventDoubleClick = true,
  disabled = false,
  type = "button",
  onClick,
  children,
  ...props
}: ButtonProps) {
  const inFlightRef = useRef(false);
  const isMountedRef = useRef(true);
  const [autoPending, setAutoPending] = useState(false);

  useEffect(() => {
    // Re-arm mount flag for React 19 StrictMode double-invocation in development/tests.
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const isBusy = Boolean(isLoading || loading || autoPending);
  const isDisabled = Boolean(disabled || isBusy);
  const classes = cn(buttonVariants({ variant, size }), className);

  function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    // Synchronous ref check blocks rapid double-clicks before React commits state updates.
    if (isDisabled || (preventDoubleClick && inFlightRef.current)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    const result: unknown = onClick?.(event);
    if (preventDoubleClick && isPromiseLike(result)) {
      inFlightRef.current = true;
      setAutoPending(true);
      void Promise.resolve(result)
        .finally(() => {
          inFlightRef.current = false;
          if (isMountedRef.current) {
            setAutoPending(false);
          }
        })
        // Prevent unhandled rejection noise when an async handler rejects after releasing the lock.
        .catch(() => undefined);
    }
  }

  if (asChild) {
    // Slot requires a single child element; omit inline spinner element to preserve slot invariance.
    return (
      <Slot
        className={classes}
        aria-disabled={isDisabled || undefined}
        aria-busy={isBusy || undefined}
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
      aria-busy={isBusy || undefined}
      onClick={handleClick}
      {...props}
    >
      {isBusy ? (
        <Loader2
          className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : null}
      {isBusy ? (loadingText ?? children) : children}
    </button>
  );
}
