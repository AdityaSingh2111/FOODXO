// src/features/subscriptions/kitchen-workspace-trust-card.tsx
// Verified Home Kitchen Workspace photo trust banner shown in Daily Tiffins subscription tab.
"use client";

import { ShieldCheck } from "lucide-react";
import Image from "next/image";

export interface KitchenWorkspaceTrustCardProps {
  readonly kitchenName: string;
  readonly kitchenPhotoUrl?: string | null | undefined;
}

/** Displays the verified Home Kitchen Workspace photo above daily tiffin subscription plans. */
export function KitchenWorkspaceTrustCard({
  kitchenName,
  kitchenPhotoUrl,
}: KitchenWorkspaceTrustCardProps) {
  if (!kitchenPhotoUrl) {
    return null;
  }

  return (
    <section
      aria-label="Verified Home Kitchen Workspace"
      className="border-border-subtle bg-surface-subtle mb-4 overflow-hidden rounded-[var(--card-radius)] border shadow-[var(--shadow-sm)] sm:flex sm:items-stretch"
    >
      <div className="bg-surface-muted relative aspect-[16/10] w-full shrink-0 sm:w-56">
        <Image
          unoptimized
          fill
          src={kitchenPhotoUrl}
          alt={`${kitchenName} home kitchen workspace`}
          sizes="(max-width: 640px) 100vw, 224px"
          className="object-cover"
        />
      </div>
      <div className="flex flex-1 flex-col justify-center gap-1 p-3.5 sm:p-4">
        <p className="text-success inline-flex items-center gap-1.5 text-xs font-semibold">
          <ShieldCheck aria-hidden="true" className="size-4 shrink-0" />
          <span>Verified Home Kitchen Workspace</span>
        </p>
        <h2 className="text-text-primary text-sm font-semibold">
          Real kitchen photo submitted for safety review
        </h2>
        <p className="text-text-secondary text-xs leading-relaxed">
          Inspect {kitchenName}&apos;s verified preparation workspace before starting a recurring
          daily tiffin plan.
        </p>
      </div>
    </section>
  );
}
