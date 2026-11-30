// src/components/ui/dialog.tsx
// Desktop-centred accessible modal wrapper backed by @radix-ui/react-dialog.
"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils/cn";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogPortal = DialogPrimitive.Portal;
export const DialogClose = DialogPrimitive.Close;

/**
 * Backdrop scrim using neutral ink opacity (`z-overlay`) without blur/glassmorphism.
 */
export function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn(
        "bg-text-primary/50 fixed inset-0 z-[var(--z-overlay)]",
        "transition-opacity duration-[var(--duration-base)] ease-[var(--ease-standard)]",
        className
      )}
      {...props}
    />
  );
}

export interface DialogContentProps extends React.ComponentProps<typeof DialogPrimitive.Content> {
  /** Controls visibility of the top-right 44px close button. */
  showCloseButton?: boolean | undefined;
}

/**
 * Centred dialog surface (`z-modal`) with focus trapping, Escape dismissal, and 44px close control.
 */
export function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogContentProps) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        className={cn(
          "border-border-subtle bg-surface-overlay text-text-primary fixed top-1/2 left-1/2 z-[var(--z-modal)] grid max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-[var(--card-radius)] border p-6 shadow-lg",
          "focus-visible:outline-none",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton ? (
          <DialogPrimitive.Close
            aria-label="Close dialog"
            className={cn(
              "text-text-secondary absolute top-3 right-3 inline-flex min-h-[var(--control-hit-size)] min-w-[var(--control-hit-size)] items-center justify-center rounded-[var(--radius-md)]",
              "hover:bg-surface-muted hover:text-text-primary",
              "focus-visible:outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2"
            )}
          >
            <X className="size-4" aria-hidden="true" />
          </DialogPrimitive.Close>
        ) : null}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

/**
 * Header layout container inside `DialogContent`.
 */
export function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1.5 pr-10 text-left", className)} {...props} />;
}

/**
 * Footer action bar inside `DialogContent`.
 */
export function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      {...props}
    />
  );
}

/**
 * Accessible dialog heading using `Plus Jakarta Sans`.
 */
export function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn("font-display text-text-primary text-lg leading-snug font-semibold", className)}
      {...props}
    />
  );
}

/**
 * Accessible dialog supporting description.
 */
export function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn("text-text-secondary text-sm", className)}
      {...props}
    />
  );
}
