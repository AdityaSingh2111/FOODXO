// src/components/ui/responsive-modal.tsx
// Adaptive modal rendering BottomSheet below 640px and Dialog at 640px+ without SSR mismatch.
"use client";

import { useSyncExternalStore } from "react";

import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetFooter,
  BottomSheetHeader,
  BottomSheetTitle,
} from "@/components/ui/bottom-sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const MOBILE_MEDIA_QUERY = "(max-width: 639px)";

function subscribeToMediaQuery(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mediaQuery = window.matchMedia(MOBILE_MEDIA_QUERY);
  mediaQuery.addEventListener("change", callback);
  return () => {
    mediaQuery.removeEventListener("change", callback);
  };
}

function getMobileSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

function getServerSnapshot(): boolean {
  // Always match desktop Dialog on SSR so initial hydration never diverges from server HTML.
  return false;
}

export interface ResponsiveModalProps {
  /** Controlled open state. */
  open: boolean;
  /** Callback invoked when open state changes via close, backdrop, Escape, or swipe. */
  onOpenChange: (open: boolean) => void;
  /** Accessible modal title required for screen readers. */
  title: string;
  /** Optional supporting summary rendered under the title. */
  description?: string | undefined;
  /** Modal body contents. */
  children: React.ReactNode;
  /** Optional footer action row. */
  footer?: React.ReactNode | undefined;
  /** Optional class override passed to the active modal/sheet content container. */
  className?: string | undefined;
}

/**
 * Adaptive overlay container rendering `BottomSheet` on `< 640px` viewports and `Dialog` at `640px+`.
 */
export function ResponsiveModal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: ResponsiveModalProps) {
  const isMobile = useSyncExternalStore(
    subscribeToMediaQuery,
    getMobileSnapshot,
    getServerSnapshot
  );

  const describedByProps = description ? {} : { "aria-describedby": undefined };

  if (isMobile) {
    return (
      <BottomSheet open={open} onOpenChange={onOpenChange}>
        <BottomSheetContent className={className} {...describedByProps}>
          <BottomSheetHeader>
            <BottomSheetTitle>{title}</BottomSheetTitle>
            {description ? <BottomSheetDescription>{description}</BottomSheetDescription> : null}
          </BottomSheetHeader>
          <div>{children}</div>
          {footer ? <BottomSheetFooter>{footer}</BottomSheetFooter> : null}
        </BottomSheetContent>
      </BottomSheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={className} {...describedByProps}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <div>{children}</div>
        {footer ? <DialogFooter>{footer}</DialogFooter> : null}
      </DialogContent>
    </Dialog>
  );
}
