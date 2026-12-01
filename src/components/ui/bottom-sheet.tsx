// src/components/ui/bottom-sheet.tsx
// Mobile-first swipeable bottom sheet primitive backed by Vaul.
"use client";

import { X } from "lucide-react";
import { Drawer as DrawerPrimitive } from "vaul";

import { cn } from "@/lib/utils/cn";

export const BottomSheetTrigger = DrawerPrimitive.Trigger;
export const BottomSheetPortal = DrawerPrimitive.Portal;
export const BottomSheetClose = DrawerPrimitive.Close;

/**
 * Swipeable bottom sheet root defaulting `shouldScaleBackground` to `false` for stable mobile CLS.
 */
export function BottomSheet({
  shouldScaleBackground = false,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Root>) {
  return <DrawerPrimitive.Root shouldScaleBackground={shouldScaleBackground} {...props} />;
}

/**
 * Backdrop overlay for `BottomSheet` using neutral scrim opacity (`z-overlay`).
 */
export function BottomSheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Overlay>) {
  return (
    <DrawerPrimitive.Overlay
      className={cn("bg-text-primary/50 fixed inset-0 z-[var(--z-overlay)]", className)}
      {...props}
    />
  );
}

export interface BottomSheetContentProps extends React.ComponentProps<
  typeof DrawerPrimitive.Content
> {
  /** Controls visibility of the keyboard-accessible 44px close button. */
  showCloseButton?: boolean | undefined;
}

/**
 * Bottom sheet surface (`z-drawer`) with drag handle and safe-area bottom inset padding.
 */
export function BottomSheetContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: BottomSheetContentProps) {
  return (
    <BottomSheetPortal>
      <BottomSheetOverlay />
      <DrawerPrimitive.Content
        className={cn(
          "border-border-subtle text-text-primary fixed inset-x-0 bottom-0 z-[var(--z-drawer)] flex max-h-[90dvh] flex-col rounded-t-[var(--sheet-radius-top)] border-t bg-[var(--sheet-bg)] shadow-lg",
          "pb-[env(safe-area-inset-bottom)] focus-visible:outline-none",
          className
        )}
        {...props}
      >
        <div
          aria-hidden="true"
          className="bg-border-control/60 mx-auto mt-3 mb-2 h-1.5 w-10 shrink-0 rounded-full"
        />
        {showCloseButton ? (
          <DrawerPrimitive.Close
            aria-label="Close sheet"
            className={cn(
              "text-text-secondary absolute top-2.5 right-3 inline-flex min-h-[var(--control-hit-size)] min-w-[var(--control-hit-size)] items-center justify-center rounded-[var(--radius-md)]",
              "hover:bg-surface-muted hover:text-text-primary",
              "focus-visible:outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2"
            )}
          >
            <X className="size-4" aria-hidden="true" />
          </DrawerPrimitive.Close>
        ) : null}
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto overscroll-y-contain px-4 pb-4">
          {children}
        </div>
      </DrawerPrimitive.Content>
    </BottomSheetPortal>
  );
}

/**
 * Header container inside `BottomSheetContent`.
 */
export function BottomSheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1 pr-10 text-left", className)} {...props} />;
}

/**
 * Footer action bar inside `BottomSheetContent`.
 */
export function BottomSheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mt-auto flex flex-col gap-2 pt-2", className)} {...props} />;
}

/**
 * Accessible bottom sheet heading.
 */
export function BottomSheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Title>) {
  return (
    <DrawerPrimitive.Title
      className={cn("font-display text-text-primary text-lg leading-snug font-semibold", className)}
      {...props}
    />
  );
}

/**
 * Accessible bottom sheet supporting description.
 */
export function BottomSheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Description>) {
  return (
    <DrawerPrimitive.Description
      className={cn("text-text-secondary text-sm", className)}
      {...props}
    />
  );
}
