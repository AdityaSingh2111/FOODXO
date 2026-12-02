// src/features/discovery/share-kitchen-button.tsx
// Native Web Share button with WhatsApp deep-link and clipboard fallback dialog for kitchen pages.
"use client";

import { Check, Copy, MessageCircle, Share2 } from "lucide-react";
import { useState } from "react";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  toast,
} from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";

export interface ShareKitchenButtonProps {
  /** Kitchen display name shown in shared message text. */
  readonly kitchenName: string;
  /** Verified URL slug used to build the canonical storefront link. */
  readonly kitchenSlug: string;
  /** Optional canonical origin passed by Server Components for SSR/test determinism. */
  readonly baseUrl?: string | undefined;
  /** Compact 44x44 icon-only circular variant for photo cover overlays. */
  readonly iconOnly?: boolean | undefined;
  /** Optional class override on the share button trigger. */
  readonly className?: string | undefined;
  /** Optional tabIndex override (e.g., `-1` inside hidden sticky headers). */
  readonly tabIndex?: number | undefined;
}

/**
 * Triggers the native OS share sheet when supported, or opens an accessible fallback menu
 * offering 1-tap WhatsApp sharing (`https://wa.me/...`) and link copying.
 */
export function ShareKitchenButton({
  kitchenName,
  kitchenSlug,
  baseUrl,
  iconOnly = false,
  className,
  tabIndex,
}: ShareKitchenButtonProps) {
  const [fallbackOpen, setFallbackOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const kitchenPath = routes.public.kitchen(kitchenSlug);
  const shareUrl =
    typeof window !== "undefined" && window.location.origin
      ? `${window.location.origin}${kitchenPath}`
      : `${(baseUrl ?? "").replace(/\/+$/, "")}${kitchenPath}`;

  const shareText = `Order fresh homemade food from ${kitchenName} on ${brandConfig.shortName}!`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;

  async function handleShareClick() {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: kitchenName,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        // Fall through cleanly to WhatsApp / Copy Link dialog if Web Share rejects.
      }
    }

    setCopied(false);
    setFallbackOpen(true);
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success("Kitchen link copied to clipboard.");
    } catch {
      toast.error("Couldn't copy link automatically. Please copy the URL from your address bar.");
    }
  }

  return (
    <>
      <Button
        type="button"
        variant={iconOnly ? "ghost" : "outline"}
        size="md"
        tabIndex={tabIndex}
        onClick={() => void handleShareClick()}
        aria-label={iconOnly ? "Share kitchen" : `Share ${kitchenName}`}
        className={className}
      >
        <Share2 aria-hidden="true" className="size-4" />
        {iconOnly ? null : <span>Share Kitchen</span>}
      </Button>

      <Dialog open={fallbackOpen} onOpenChange={setFallbackOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Share {kitchenName}</DialogTitle>
            <DialogDescription>
              Send this kitchen&apos;s fresh daily menu to friends or family.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-2 flex flex-col gap-3">
            <Button asChild size="md" variant="primary" className="w-full justify-center">
              <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
                <MessageCircle aria-hidden="true" className="size-4" />
                <span>Share on WhatsApp</span>
              </a>
            </Button>

            <Button
              type="button"
              size="md"
              variant="outline"
              onClick={() => void handleCopyLink()}
              className="w-full justify-center"
            >
              {copied ? (
                <>
                  <Check aria-hidden="true" className="size-4" />
                  <span>Link copied</span>
                </>
              ) : (
                <>
                  <Copy aria-hidden="true" className="size-4" />
                  <span>Copy Link</span>
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
