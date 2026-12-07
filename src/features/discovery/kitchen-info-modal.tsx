// src/features/discovery/kitchen-info-modal.tsx
// Lazy-loaded ResponsiveModal body showing kitchen biography, service zone, and FSSAI registration.
"use client";

import { Leaf, MapPin, ShieldCheck } from "lucide-react";
import Image from "next/image";

import { VerifiedChefBadge } from "@/components/patterns";
import { Badge, ResponsiveModal } from "@/components/ui";
import { isOptimizableImageSrc } from "@/lib/media/image-optimization";
import { buildWorkspacePhotoAlt } from "@/lib/seo/alt-text";

export interface KitchenInfoModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly kitchenName: string;
  readonly description: string;
  readonly isAcceptingOrders: boolean;
  readonly isPureVeg: boolean;
  readonly isVerifiedChef?: boolean | undefined;
  readonly fssaiNumber: string | null;
  readonly localityName?: string | undefined;
  readonly distanceKm?: number | null | undefined;
  readonly kitchenPhotoUrl?: string | null | undefined;
}

/**
 * Responsive modal presenting verified kitchen details, workspace photography, and FSSAI license.
 */
export function KitchenInfoModal({
  open,
  onOpenChange,
  kitchenName,
  description,
  isAcceptingOrders,
  isPureVeg,
  isVerifiedChef = false,
  fssaiNumber,
  localityName,
  distanceKm = null,
  kitchenPhotoUrl = null,
}: KitchenInfoModalProps) {
  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title={kitchenName}
      description={
        localityName
          ? `${localityName} · Homestyle kitchen & FSSAI verification`
          : "Homestyle kitchen details & FSSAI verification"
      }
    >
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isAcceptingOrders ? "success" : "neutral"}>
            {isAcceptingOrders ? "Open & accepting orders" : "Temporarily paused"}
          </Badge>
          {isVerifiedChef ? <VerifiedChefBadge size="md" /> : null}
          {isPureVeg ? (
            <Badge variant="success" className="gap-1">
              <Leaf aria-hidden="true" className="size-3" />
              <span>Pure Veg Kitchen</span>
            </Badge>
          ) : null}
        </div>

        {kitchenPhotoUrl ? (
          <div className="border-border-subtle bg-surface-subtle overflow-hidden rounded-[var(--radius-md)] border">
            <div className="bg-surface-muted relative aspect-[16/9] w-full">
              <Image
                unoptimized={!isOptimizableImageSrc(kitchenPhotoUrl)}
                fill
                loading="lazy"
                decoding="async"
                src={kitchenPhotoUrl}
                alt={buildWorkspacePhotoAlt(kitchenName)}
                sizes="(max-width: 640px) 100vw, 480px"
                className="object-cover"
              />
            </div>
            <div className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium">
              <ShieldCheck aria-hidden="true" className="text-success size-3.5 shrink-0" />
              <span className="text-text-primary">Home Kitchen Workspace</span>
            </div>
          </div>
        ) : null}

        <div className="space-y-1">
          <h2 className="text-text-primary text-xs font-semibold tracking-wide uppercase">
            About this kitchen
          </h2>
          <p className="text-text-secondary leading-relaxed">{description}</p>
        </div>

        {localityName || distanceKm !== null ? (
          <div className="border-border-subtle bg-surface-muted/50 flex items-start gap-2.5 rounded-[var(--radius-md)] border p-3">
            <MapPin aria-hidden="true" className="text-text-secondary mt-0.5 size-4 shrink-0" />
            <div className="space-y-0.5 text-xs">
              <p className="text-text-primary font-semibold">Service locality &amp; zone</p>
              <p className="text-text-secondary tabular-nums-currency">
                {localityName ?? "Local delivery zone"}
                {distanceKm !== null ? ` · ${distanceKm.toFixed(1)} km from your location` : ""}
              </p>
            </div>
          </div>
        ) : null}

        <div className="border-border-subtle bg-surface-muted/50 flex items-start gap-2.5 rounded-[var(--radius-md)] border p-3">
          <ShieldCheck aria-hidden="true" className="text-success mt-0.5 size-4 shrink-0" />
          <div className="space-y-0.5 text-xs">
            <p className="text-text-primary font-semibold">FSSAI Food Safety Registration</p>
            {fssaiNumber ? (
              <p className="tabular-nums-currency text-text-primary font-mono font-semibold">
                FSSAI License: {fssaiNumber}
              </p>
            ) : (
              <p className="text-text-secondary">
                Verified home kitchen onboarding documentation on file.
              </p>
            )}
          </div>
        </div>
      </div>
    </ResponsiveModal>
  );
}
