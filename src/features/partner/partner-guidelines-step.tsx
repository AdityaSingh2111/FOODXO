// src/features/partner/partner-guidelines-step.tsx
// Step 2 mandatory Hygiene, FSSAI & Packaging Guidelines acceptance checklist and Step 4 review summary.
"use client";

import { CheckCircle2 } from "lucide-react";
import Link from "next/link";

import { Checkbox } from "@/components/ui";
import { routes } from "@/config/routes";

import { PARTNER_GUIDELINES } from "./types";

import type { GuidelinesChecklist, GuidelinesChecklistKey } from "@/lib/validation";

export interface PartnerGuidelinesStepProps {
  readonly checklist: GuidelinesChecklist;
  readonly onToggle: (key: GuidelinesChecklistKey, checked: boolean) => void;
}

/** Step 2 interactive hygiene, FSSAI, and leak-proof packaging checklist. */
export function PartnerGuidelinesStep({ checklist, onToggle }: PartnerGuidelinesStepProps) {
  const acceptedCount = PARTNER_GUIDELINES.filter((g) => checklist[g.key]).length;

  return (
    <div className="space-y-3">
      <p className="text-text-secondary text-sm leading-relaxed">
        Confirm all five Hygiene, FSSAI &amp; Packaging Guidelines to continue ({acceptedCount} of{" "}
        {PARTNER_GUIDELINES.length} confirmed). Review our{" "}
        <Link
          href={routes.public.foodSafety}
          className="text-primary hover:text-primary-hover focus-visible:outline-focus-ring font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Food Safety Standards
        </Link>{" "}
        and{" "}
        <Link
          href={routes.public.terms}
          className="text-primary hover:text-primary-hover focus-visible:outline-focus-ring font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Partner Terms
        </Link>
        .
      </p>
      <div className="space-y-2.5">
        {PARTNER_GUIDELINES.map((item) => {
          const checkId = `guideline-${item.key}`;
          return (
            <div
              key={item.key}
              className="border-border-subtle bg-surface-muted flex items-start gap-3 rounded-[var(--radius-md)] border p-3.5"
            >
              <Checkbox
                id={checkId}
                checked={checklist[item.key]}
                onCheckedChange={(checked) => onToggle(item.key, checked === true)}
              />
              <label htmlFor={checkId} className="cursor-pointer space-y-0.5 text-sm">
                <span className="text-text-primary block font-semibold">{item.title}</span>
                <span className="text-text-secondary block text-xs leading-relaxed">
                  {item.description}
                </span>
              </label>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Step 4 read-only summary reviewing kitchen details before final submission. */
export function PartnerReviewStep({
  kitchenName,
  fssaiNumber,
  localityName,
  radiusKm,
  addressLine,
  cuisineSummary,
  isPureVeg = false,
}: {
  readonly kitchenName: string;
  readonly fssaiNumber: string;
  readonly localityName: string;
  readonly radiusKm: string;
  readonly addressLine: string;
  readonly cuisineSummary: string;
  readonly isPureVeg?: boolean | undefined;
}) {
  return (
    <dl className="border-border-subtle bg-surface-muted grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border p-4 text-sm sm:grid-cols-2">
      <div>
        <dt className="text-text-secondary text-xs">Kitchen name</dt>
        <dd className="text-text-primary font-semibold">{kitchenName}</dd>
      </div>
      <div>
        <dt className="text-text-secondary text-xs">Kitchen type</dt>
        <dd className="text-text-primary font-semibold">
          {isPureVeg ? "100% Pure Veg Kitchen" : "Mixed (Veg & Non-Veg)"}
        </dd>
      </div>
      <div>
        <dt className="text-text-secondary text-xs">14-digit FSSAI</dt>
        <dd className="text-text-primary font-mono font-semibold">{fssaiNumber}</dd>
      </div>
      <div>
        <dt className="text-text-secondary text-xs">Locality &amp; radius</dt>
        <dd className="text-text-primary font-semibold">
          {localityName} · {radiusKm} km
        </dd>
      </div>
      <div>
        <dt className="text-text-secondary text-xs">Guidelines compliance</dt>
        <dd className="text-success flex items-center gap-1 font-semibold">
          <CheckCircle2 aria-hidden="true" className="size-4" />
          <span>All 5 guidelines confirmed</span>
        </dd>
      </div>
      <div className="sm:col-span-2">
        <dt className="text-text-secondary text-xs">Address &amp; specialty</dt>
        <dd className="text-text-primary text-xs leading-relaxed">
          {addressLine} — {cuisineSummary}
        </dd>
      </div>
    </dl>
  );
}
