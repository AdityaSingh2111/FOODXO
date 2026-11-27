// src/components/ui/error-state.tsx
// Standardised recoverable error panel with alert semantics and optional retry trigger.
import { AlertCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

export interface ErrorStateProps extends Omit<React.ComponentProps<"div">, "title"> {
  /** Concise error summary shown to the user. */
  title: string;
  /** Optional guidance explaining why the failure happened or how to recover. */
  description?: string | undefined;
  /** Optional retry handler; renders a standardised retry button when provided. */
  onRetry?: (() => void) | undefined;
  /** Accessible label for the retry button. */
  retryLabel?: string | undefined;
  /** Optional custom action slot (useful in Server Components instead of `onRetry`). */
  action?: React.ReactNode | undefined;
}

/**
 * Reusable recoverable error UI state exposing `role="alert"` for assistive technologies.
 */
export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel = "Try again",
  action,
  className,
  ...props
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "border-error/30 bg-error-bg flex flex-col items-center justify-center gap-3 rounded-[var(--card-radius)] border px-6 py-8 text-center",
        className
      )}
      {...props}
    >
      <div
        aria-hidden="true"
        className="bg-bg text-error flex size-11 items-center justify-center rounded-full"
      >
        <AlertCircle className="size-5" />
      </div>
      <div className="flex max-w-sm flex-col gap-1">
        <h3 className="font-display text-error text-base font-semibold">{title}</h3>
        {description ? <p className="text-text-primary text-sm">{description}</p> : null}
      </div>
      {onRetry || action ? (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {onRetry ? (
            <Button type="button" variant="outline" onClick={onRetry}>
              {retryLabel}
            </Button>
          ) : null}
          {action}
        </div>
      ) : null}
    </div>
  );
}
