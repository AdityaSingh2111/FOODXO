// src/features/discovery/kitchen-info-sheet.tsx
// Accessible BottomSheet / Dialog exposing full kitchen bio, zone details, and 14-digit FSSAI license.
"use client";

import { Info, Leaf, MapPin, ShieldCheck } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

import { VerifiedChefBadge } from "@/components/patterns";
import { Badge, Button, ResponsiveModal } from "@/components/ui";

export interface KitchenInfoSheetProps {
  /** Verified kitchen display name shown as modal title. */
  readonly kitchenName: string;
  /** Full kitchen story / culinary specialties moved off the fold. */
  readonly description: string;
  /** Live order-acceptance status. */
  readonly isAcceptingOrders: boolean;
  /** Pure-veg kitchen certification flag. */
  readonly isPureVeg: boolean;
  /** Admin-verified chef badge status. */
  readonly isVerifiedChef?: boolean | undefined;
  /** 14-digit FSSAI registration number when verified. */
  readonly fssaiNumber: string | null;
  /** Neighbourhood locality label. */
  readonly localityName?: string | undefined;
  /** Approximate distance from shopper locality in km. */
  readonly distanceKm?: number | null | undefined;
  /** Verified chef-uploaded Home Kitchen Workspace cover photo URL when published. */
  readonly kitchenPhotoUrl?: string | null | undefined;
}

/**
 * Compact `44px` trigger opening a `ResponsiveModal` (`BottomSheet` on mobile, `Dialog` on desktop)
 * with kitchen biography, delivery zone details, and raw 14-digit FSSAI registration.
 */
export function KitchenInfoSheet({
  kitchenName,
  description,
  isAcceptingOrders,
  isPureVeg,
  isVerifiedChef = false,
  fssaiNumber,
  localityName,
  distanceKm = null,
  kitchenPhotoUrl = null,
}: KitchenInfoSheetProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="md"
        preventDoubleClick={false}
        onClick={() => setOpen(true)}
        className="text-text-primary h-11 min-h-[var(--control-hit-size)] shrink-0 rounded-[var(--badge-radius)] px-3 text-xs font-semibold"
      >
        <Info aria-hidden="true" className="text-text-secondary size-3.5 shrink-0" />
        <span>Kitchen info &amp; FSSAI</span>
      </Button>

      {open ? (
        <ResponsiveModal
          open={open}
          onOpenChange={setOpen}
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
                    unoptimized
                    fill
                    src={kitchenPhotoUrl}
                    alt={`${kitchenName} home kitchen workspace`}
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
      ) : null}
    </>
  );
}
