// src/features/admin/chef-verification-card.tsx
// Admin AAL2 review card for staged post-approval chef PII, KYC doc, and kitchen workspace updates.
"use client";

import Image from "next/image";
import Link from "next/link";

import { VerifiedChefBadge } from "@/components/patterns";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui";
import { routes } from "@/config/routes";
import { formatIstDateTime } from "@/lib/utils/ist-format";

import { AdminIdentityMatchPanel } from "./admin-identity-match-panel";
import { AdminVerificationControls } from "./admin-verification-controls";

import type { AdminVerificationRequestItem } from "@/lib/domain/chef-verification.types";

export interface ChefVerificationCardProps {
  readonly item: AdminVerificationRequestItem;
  readonly isSubmitting: boolean;
  readonly onReview: (input: {
    readonly requestId: string;
    readonly decision: "approved" | "rejected";
    readonly grantVerifiedBadge: boolean;
    readonly fssaiVerified: boolean;
    readonly approveKitchenPhoto: boolean;
    readonly adminNotes?: string | undefined;
  }) => Promise<void>;
}

/** Side-by-side PII diff, signed document preview, and smart AAL2 verification controls. */
export function ChefVerificationCard({ item, isSubmitting, onReview }: ChefVerificationCardProps) {
  const { currentProfile: cur, proposed: prop, previews } = item;
  const mergedName = prop.legalFullName ?? cur?.legalFullName;
  const mergedGender = prop.gender ?? cur?.gender;
  const mergedDob = prop.dateOfBirth ?? cur?.dateOfBirth;
  const mergedPhone = prop.privatePhone ?? cur?.privatePhone;

  const hasCompletePii = Boolean(mergedName?.trim() && mergedGender && mergedDob && mergedPhone);
  const hasGovtId = Boolean(prop.kycDocKey ?? cur?.kycDocKey);
  const hasFssaiDoc = Boolean(prop.fssaiDocKey ?? cur?.fssaiDocKey);

  const documents = [
    {
      slot: "identity_proof" as const,
      label: "Government ID",
      objectKey: prop.kycDocKey ?? cur?.kycDocKey ?? null,
      previewUrl: previews.kycDocUrl,
    },
    {
      slot: "fssai_certificate" as const,
      label: "FSSAI Certificate",
      objectKey: prop.fssaiDocKey ?? cur?.fssaiDocKey ?? null,
      previewUrl: previews.fssaiDocUrl,
    },
    {
      slot: "kitchen_photo" as const,
      label: "Kitchen Photo",
      objectKey: prop.kitchenPhotoKey ?? cur?.kitchenPhotoKey ?? null,
      previewUrl: previews.kitchenPhotoUrl,
    },
  ] as const;

  return (
    <Card data-verification-req-id={item.id}>
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-text-primary text-lg font-bold">
                {item.kitchenDisplayName}
              </h2>
              {item.kitchenVerified ? <VerifiedChefBadge size="sm" /> : null}
            </div>
            <p className="text-text-secondary text-xs">
              {item.applicantEmail ?? item.userId} · Updated {formatIstDateTime(item.updatedAt)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {item.kitchenSlug ? (
              <Link
                href={routes.public.kitchen(item.kitchenSlug)}
                className="text-text-link text-xs font-semibold hover:underline"
              >
                View Storefront →
              </Link>
            ) : null}
            <Badge variant="warning">Pending Verification</Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {item.currentCoverImageUrl && prop.kitchenPhotoKey ? (
          <div className="border-border-subtle bg-surface-muted flex items-center gap-3 rounded-[var(--radius-md)] border p-2.5 text-xs">
            <div className="relative h-11 w-16 shrink-0 overflow-hidden rounded-[var(--radius-sm)]">
              <Image
                unoptimized
                fill
                src={item.currentCoverImageUrl}
                alt={`${item.kitchenDisplayName} live storefront cover`}
                sizes="64px"
                className="object-cover"
              />
            </div>
            <p className="text-text-secondary">
              <strong className="text-text-primary">Current live cover:</strong> remains active on
              storefront until new photo is approved.
            </p>
          </div>
        ) : null}

        <AdminIdentityMatchPanel
          cardId={item.id}
          current={cur}
          proposed={prop}
          documents={documents}
        />

        <AdminVerificationControls
          cardId={item.id}
          mode="update"
          hasCompletePii={hasCompletePii}
          hasGovtId={hasGovtId}
          hasFssaiDoc={hasFssaiDoc}
          isAlreadyVerified={item.kitchenVerified}
          isAlreadyFssaiVerified={Boolean(cur?.fssaiVerifiedAt)}
          showPhotoApprovalOption={Boolean(prop.kitchenPhotoKey)}
          defaultApproveKitchenPhoto={Boolean(prop.kitchenPhotoKey && item.publishKitchenPhoto)}
          approveButtonLabel="Approve Updates"
          isSubmitting={isSubmitting}
          onSubmitDecision={async (payload) => {
            if (payload.decision === "changes_requested") return;
            await onReview({
              requestId: item.id,
              decision: payload.decision,
              grantVerifiedBadge: payload.grantVerifiedBadge,
              fssaiVerified: payload.fssaiVerified,
              approveKitchenPhoto: payload.approveKitchenPhoto,
              ...(payload.note ? { adminNotes: payload.note } : {}),
            });
          }}
        />
      </CardContent>
    </Card>
  );
}
