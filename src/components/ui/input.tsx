// src/components/ui/input.tsx
// Accessible single-line form input primitive with 44px touch height and error state.
import { cn } from "@/lib/utils/cn";

export interface InputProps extends React.ComponentProps<"input"> {
  /** Applies error border styling and sets `aria-invalid="true"`. */
  error?: boolean | undefined;
}

/**
 * Shared single-line text, numeric, or phone input meeting 44px minimum mobile touch height
 * and WCAG AA non-text border contrast.
 */
export function Input({ className, type = "text", error, ...props }: InputProps) {
  const isInvalid =
    Boolean(error) || props["aria-invalid"] === true || props["aria-invalid"] === "true";

  return (
    <input
      type={type}
      aria-invalid={isInvalid ? true : undefined}
      className={cn(
        "text-text-primary flex min-h-[var(--input-height)] w-full rounded-[var(--input-radius)] border bg-[var(--input-bg)] px-3 py-2 font-sans text-base sm:text-sm",
        "placeholder:text-text-tertiary",
        "transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
        "focus-visible:outline-2 focus-visible:outline-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50",
        isInvalid
          ? "focus-visible:outline-error border-[var(--input-border-error)]"
          : "focus-visible:outline-focus-ring border-[var(--input-border)]",
        className
      )}
      {...props}
    />
  );
}
