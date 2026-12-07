// src/features/discovery/kitchen-info-sheet.tsx
// Accessible 44px trigger lazy-loading KitchenInfoModal (BottomSheet / Dialog) only when opened.
"use client";

import { Info } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";

import { Button } from "@/components/ui";

const KitchenInfoModal = dynamic(
  () => import("@/features/discovery/kitchen-info-modal").then((mod) => mod.KitchenInfoModal),
  { ssr: false, loading: () => null }
);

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
 * Compact `44px` trigger lazy-loading a `ResponsiveModal` (`BottomSheet` on mobile, `Dialog` on
 * desktop) with kitchen biography, delivery zone details, and raw 14-digit FSSAI registration.
 */
export function KitchenInfoSheet(props: KitchenInfoSheetProps) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="md"
        preventDoubleClick={false}
        onClick={() => {
          setHasOpened(true);
          setOpen(true);
        }}
        className="text-text-primary h-11 min-h-[var(--control-hit-size)] shrink-0 rounded-[var(--badge-radius)] px-3 text-xs font-semibold"
      >
        <Info aria-hidden="true" className="text-text-secondary size-3.5 shrink-0" />
        <span>Kitchen info &amp; FSSAI</span>
      </Button>

      {open || hasOpened ? (
        <KitchenInfoModal open={open} onOpenChange={setOpen} {...props} />
      ) : null}
    </>
  );
}
