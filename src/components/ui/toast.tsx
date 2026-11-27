// src/components/ui/toast.tsx
// Non-blocking toast container and helper re-exports backed by Sonner and semantic tokens.
"use client";

import { Toaster as SonnerToaster, toast } from "sonner";

import { cn } from "@/lib/utils/cn";

export type ToasterProps = React.ComponentProps<typeof SonnerToaster>;

/**
 * Application-wide toast viewport styled with semantic tokens and accessible defaults.
 */
export function Toaster({
  className,
  position = "bottom-center",
  visibleToasts = 3,
  duration = 4000,
  toastOptions,
  ...props
}: ToasterProps) {
  return (
    <SonnerToaster
      position={position}
      visibleToasts={visibleToasts}
      duration={duration}
      className={cn("z-[var(--z-toast)] font-sans", className)}
      toastOptions={{
        ...toastOptions,
        classNames: {
          toast:
            "rounded-[var(--card-radius)] border border-border-subtle bg-surface-overlay text-text-primary shadow-md font-sans",
          title: "text-sm font-semibold text-text-primary",
          description: "text-xs text-text-secondary",
          actionButton:
            "min-h-[var(--btn-height-sm)] rounded-[var(--btn-radius)] bg-primary px-3 text-xs font-semibold text-primary-fg",
          cancelButton:
            "min-h-[var(--btn-height-sm)] rounded-[var(--btn-radius)] border border-border-control bg-bg px-3 text-xs font-medium text-text-primary",
          success: "border-success/30 bg-success-bg text-success",
          error: "border-error/30 bg-error-bg text-error",
          warning: "border-warning/30 bg-warning-bg text-warning",
          info: "border-border-control/40 bg-info-bg text-info",
          ...toastOptions?.classNames,
        },
      }}
      {...props}
    />
  );
}

export { toast };
