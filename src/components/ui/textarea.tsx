// src/components/ui/textarea.tsx
// Accessible multi-line form input primitive for descriptions, bios, and audit notes.
import { cn } from "@/lib/utils/cn";

export interface TextareaProps extends React.ComponentProps<"textarea"> {
  /** Applies error border styling and sets `aria-invalid="true"`. */
  error?: boolean | undefined;
}

/**
 * Shared multi-line textarea control with WCAG AA border contrast, error state handling,
 * and visible 2px focus indicator.
 */
export function Textarea({ className, error, ...props }: TextareaProps) {
  const isInvalid =
    Boolean(error) || props["aria-invalid"] === true || props["aria-invalid"] === "true";

  return (
    <textarea
      aria-invalid={isInvalid ? true : undefined}
      className={cn(
        "text-text-primary flex min-h-[var(--textarea-min-height)] w-full rounded-[var(--textarea-radius)] border bg-[var(--input-bg)] px-3 py-2.5 font-sans text-base sm:text-sm",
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
