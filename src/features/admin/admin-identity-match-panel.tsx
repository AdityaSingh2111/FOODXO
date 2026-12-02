// src/features/admin/admin-identity-match-panel.tsx
// Shared side-by-side private PII and signed document preview panel for Admin KYC review cards.
"use client";

import { Check, Copy, ExternalLink, FileCheck2, Lock } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

import { Badge, Button } from "@/components/ui";
import { CHEF_GENDER_LABELS } from "@/lib/validation";

import type { ChefGender } from "@/lib/validation";

export interface AdminIdentityFieldValues {
  readonly legalFullName?: string | null | undefined;
  readonly gender?: string | null | undefined;
  readonly dateOfBirth?: string | null | undefined;
  readonly privatePhone?: string | null | undefined;
}

export interface AdminIdentityDocSlot {
  readonly slot: "fssai_certificate" | "identity_proof" | "kitchen_photo";
  readonly label: string;
  readonly objectKey: string | null;
  readonly previewUrl: string | null;
}

export interface AdminIdentityMatchPanelProps {
  readonly cardId: string;
  readonly current?: AdminIdentityFieldValues | null | undefined;
  readonly proposed?: AdminIdentityFieldValues | undefined;
  readonly documents: readonly AdminIdentityDocSlot[];
}

function formatGenderLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  return value in CHEF_GENDER_LABELS ? CHEF_GENDER_LABELS[value as ChefGender] : value;
}

function isLikelyPdf(doc: AdminIdentityDocSlot): boolean {
  const key = doc.objectKey?.toLowerCase() ?? "";
  const url = doc.previewUrl?.toLowerCase() ?? "";
  return key.endsWith(".pdf") || url.includes(".pdf");
}

/** Displays entered private PII (with Current -> Proposed diff) beside signed R2 document previews. */
export function AdminIdentityMatchPanel({
  cardId,
  current,
  proposed,
  documents,
}: AdminIdentityMatchPanelProps) {
  const [copiedPhone, setCopiedPhone] = useState(false);

  const fields: ReadonlyArray<{
    readonly label: string;
    readonly cur: string | null;
    readonly prop: string | null;
    readonly isPhone?: boolean;
  }> = [
    {
      label: "Legal Full Name",
      cur: current?.legalFullName ?? null,
      prop: proposed?.legalFullName ?? null,
    },
    {
      label: "Gender",
      cur: formatGenderLabel(current?.gender),
      prop: formatGenderLabel(proposed?.gender),
    },
    {
      label: "Date of Birth",
      cur: current?.dateOfBirth ?? null,
      prop: proposed?.dateOfBirth ?? null,
    },
    {
      label: "Private Phone",
      cur: current?.privatePhone ?? null,
      prop: proposed?.privatePhone ?? null,
      isPhone: true,
    },
  ];

  const effectivePhone =
    fields.find((f) => f.isPhone)?.prop ?? fields.find((f) => f.isPhone)?.cur ?? null;

  async function handleCopyPhone() {
    if (!effectivePhone || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(effectivePhone);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      setCopiedPhone(false);
    }
  }

  return (
    <div
      aria-labelledby={`identity-match-${cardId}`}
      className="border-border-subtle bg-surface-muted/50 grid grid-cols-1 gap-4 rounded-[var(--radius-md)] border p-3.5 lg:grid-cols-2"
    >
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p
            id={`identity-match-${cardId}`}
            className="text-text-primary flex items-center gap-1.5 text-xs font-semibold"
          >
            <Lock aria-hidden="true" className="text-primary size-3.5 shrink-0" />
            <span>Entered Private Details</span>
          </p>
          {effectivePhone ? (
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => void handleCopyPhone()}
              className="min-h-[44px] px-2.5 text-xs"
            >
              {copiedPhone ? (
                <Check aria-hidden="true" className="text-success size-3.5" />
              ) : (
                <Copy aria-hidden="true" className="size-3.5" />
              )}
              <span>{copiedPhone ? "Copied" : "Copy Phone"}</span>
            </Button>
          ) : null}
        </div>

        <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
          {fields.map(({ label, cur, prop }) => {
            const hasDiff = Boolean(current !== undefined && prop && prop !== cur);
            const displayVal = prop ?? cur;
            return (
              <div
                key={label}
                className="border-border-subtle bg-surface rounded-[var(--radius-sm)] border p-2.5"
              >
                <dt className="text-text-secondary text-[11px]">{label}</dt>
                <dd className="text-text-primary mt-0.5 font-semibold break-words">
                  {hasDiff ? (
                    <span className="flex flex-wrap items-center gap-1">
                      <span className="text-text-secondary line-through">{cur ?? "None"}</span>
                      <span aria-hidden="true">→</span>
                      <Badge variant="warning">{prop}</Badge>
                    </span>
                  ) : displayVal ? (
                    displayVal
                  ) : (
                    <span className="text-text-secondary font-normal">Not provided</span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>

      <div className="space-y-2.5">
        <p className="text-text-primary text-xs font-semibold">Private Signed Document Previews</p>
        <div className="space-y-2">
          {documents.map((doc) => {
            const showThumb = Boolean(doc.previewUrl && !isLikelyPdf(doc));
            return (
              <div
                key={doc.slot}
                className="border-border-subtle bg-surface flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-sm)] border p-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {showThumb && doc.previewUrl ? (
                    <div className="border-border-subtle bg-surface-muted relative h-11 w-16 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border">
                      <Image
                        unoptimized
                        fill
                        src={doc.previewUrl}
                        alt={`${doc.label} preview`}
                        sizes="64px"
                        className="object-cover"
                      />
                    </div>
                  ) : null}
                  <div className="min-w-0">
                    {doc.previewUrl ? (
                      <p className="text-text-primary truncate text-xs font-semibold">
                        {doc.label}
                      </p>
                    ) : (
                      <Badge variant={doc.objectKey ? "info" : "neutral"}>
                        {doc.label}: {doc.objectKey ? "Attached" : "Document not uploaded"}
                      </Badge>
                    )}
                  </div>
                </div>

                {doc.previewUrl ? (
                  <Button asChild variant="outline" size="md" className="min-h-[44px] shrink-0">
                    <a href={doc.previewUrl} target="_blank" rel="noopener noreferrer">
                      <FileCheck2 aria-hidden="true" className="size-4" />
                      <span>Open full document</span>
                      <ExternalLink aria-hidden="true" className="size-3" />
                    </a>
                  </Button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
