// src/features/pwa/pwa-install-guide-sheet.tsx
// Responsive device-aware PWA install modal using BottomSheet (< md) and Dialog (>= md).
"use client";

import { useState } from "react";

import { BrandLogo } from "@/components/brand/brand-logo";
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetFooter,
  BottomSheetHeader,
  BottomSheetTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
} from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { PwaGuideInstructions } from "@/features/pwa/pwa-guide-instructions";
import { closeInstallGuide, usePwaInstall } from "@/lib/pwa/pwa-install-store";
import { useIsBelowMdViewport } from "@/lib/utils/viewport";

/**
 * Device-aware PWA installation guide rendered inside Vaul `BottomSheet` below `md`
 * and Radix `Dialog` at `md+`, driven by the shared PWA install store.
 */
export function PwaInstallGuideSheet() {
  const state = usePwaInstall();
  const isMobile = useIsBelowMdViewport();
  const [copied, setCopied] = useState(false);

  if (!state.isGuideOpen) return null;

  const title = `Install ${brandConfig.name}`;
  const description = `Install ${brandConfig.name} for 1-tap meal ordering, live slot cut-offs, and instant tiffin skips.`;

  async function handleCopyLink() {
    if (typeof window === "undefined") return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(window.location.href);
        setCopied(true);
        toast.success("Link copied — paste in Safari to install.");
        return;
      }
      toast.error("Copy the link from your browser bar and open it in Safari.");
    } catch {
      toast.error("Unable to copy automatically. Open this page in Safari to install.");
    }
  }

  function handleOpenChange(open: boolean) {
    if (!open) {
      setCopied(false);
      closeInstallGuide();
    }
  }

  const body = (
    <PwaGuideInstructions state={state} copied={copied} onCopyLink={() => void handleCopyLink()} />
  );

  const footerAction = (
    <Button type="button" variant="outline" size="md" onClick={() => handleOpenChange(false)}>
      Done
    </Button>
  );

  if (isMobile) {
    return (
      <BottomSheet open={state.isGuideOpen} onOpenChange={handleOpenChange}>
        <BottomSheetContent data-testid="pwa-install-guide-sheet">
          <BottomSheetHeader>
            <BrandLogo variant="icon" size="sm" decorative className="mb-1" />
            <BottomSheetTitle>{title}</BottomSheetTitle>
            <BottomSheetDescription>{description}</BottomSheetDescription>
          </BottomSheetHeader>
          {body}
          <BottomSheetFooter>{footerAction}</BottomSheetFooter>
        </BottomSheetContent>
      </BottomSheet>
    );
  }

  return (
    <Dialog open={state.isGuideOpen} onOpenChange={handleOpenChange}>
      <DialogContent data-testid="pwa-install-guide-sheet" className="max-w-md">
        <DialogHeader>
          <BrandLogo variant="icon" size="sm" decorative className="mb-1" />
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {body}
        <DialogFooter>{footerAction}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
