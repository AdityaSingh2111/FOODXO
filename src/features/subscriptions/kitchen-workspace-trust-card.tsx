// src/features/subscriptions/kitchen-workspace-trust-card.tsx
// Verified Home Kitchen Workspace photo trust banner shown in Daily Tiffins subscription tab.
"use client";

import { ShieldCheck } from "lucide-react";
import Image from "next/image";

import { VerifiedChefBadge } from "@/components/patterns";
import { isOptimizableImageSrc } from "@/lib/media/image-optimization";
import { buildWorkspacePhotoAlt } from "@/lib/seo/alt-text";

export interface KitchenWorkspaceTrustCardProps {
  readonly kitchenName: string;
  readonly kitchenPhotoUrl?: string | null | undefined;
  readonly isVerifiedChef?: boolean | undefined;
}

/** Displays the verified Home Kitchen Workspace photo and Verified Chef badge above daily tiffins. */
export function KitchenWorkspaceTrustCard({
  kitchenName,
  kitchenPhotoUrl,
  isVerifiedChef = false,
}: KitchenWorkspaceTrustCardProps) {
  if (!kitchenPhotoUrl && !isVerifiedChef) {
    return null;
  }

  return (
    <section
      aria-label="Verified Home Kitchen Workspace"
      className="border-border-subtle bg-surface-subtle mb-4 overflow-hidden rounded-[var(--card-radius)] border shadow-[var(--shadow-sm)] sm:flex sm:items-stretch"
    >
      {kitchenPhotoUrl ? (
        <div className="bg-surface-muted relative aspect-[16/10] w-full shrink-0 sm:w-56">
          <Image
            unoptimized={!isOptimizableImageSrc(kitchenPhotoUrl)}
            fill
            loading="lazy"
            decoding="async"
            src={kitchenPhotoUrl}
            alt={buildWorkspacePhotoAlt(kitchenName)}
            sizes="(max-width: 640px) 100vw, 224px"
            className="object-cover"
          />
        </div>
      ) : null}
      <div className="flex flex-1 flex-col justify-center gap-1.5 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          {isVerifiedChef ? <VerifiedChefBadge size="md" /> : null}
          {kitchenPhotoUrl ? (
            <p className="text-success inline-flex items-center gap-1.5 text-xs font-semibold">
              <ShieldCheck aria-hidden="true" className="size-4 shrink-0" />
              <span>Verified Home Kitchen Workspace</span>
            </p>
          ) : null}
        </div>
        <h2 className="text-text-primary text-sm font-semibold">
          {kitchenPhotoUrl
            ? "Real kitchen photo submitted for safety review"
            : "Identity & hygiene documents verified"}
        </h2>
        <p className="text-text-secondary text-xs leading-relaxed">
          {kitchenPhotoUrl
            ? `Inspect ${kitchenName}'s verified preparation workspace before starting a recurring daily tiffin plan.`
            : `${kitchenName}'s identity and FSSAI details passed manual Admin verification.`}
        </p>
      </div>
    </section>
  );
}
