// src/components/ui/empty-state.tsx
// Standardised zero-data panel providing clear context and optional recovery action.
import { cn } from "@/lib/utils/cn";

export interface EmptyStateProps extends Omit<React.ComponentProps<"div">, "title"> {
  /** Primary heading explaining what is empty. */
  title: string;
  /** Optional supporting explanation or guidance. */
  description?: string | undefined;
  /** Optional decorative icon or illustration rendered with `aria-hidden="true"`. */
  icon?: React.ReactNode | undefined;
  /** Optional call-to-action slot (e.g., `<Button>` or `<Link>`). */
  action?: React.ReactNode | undefined;
}

/**
 * Reusable zero-data UI state shared across catalog, order history, and admin queues.
 */
export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
  ...props
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "border-border-subtle bg-surface flex flex-col items-center justify-center gap-3 rounded-[var(--card-radius)] border px-6 py-10 text-center",
        className
      )}
      {...props}
    >
      {icon ? (
        <div
          aria-hidden="true"
          className="bg-surface-muted text-text-secondary flex size-11 items-center justify-center rounded-full"
        >
          {icon}
        </div>
      ) : null}
      <div className="flex max-w-sm flex-col gap-1">
        <h3 className="font-display text-text-primary text-base font-semibold">{title}</h3>
        {description ? <p className="text-text-secondary text-sm">{description}</p> : null}
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
