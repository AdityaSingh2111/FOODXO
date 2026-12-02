// src/features/admin/partner-kyc-card.tsx
// Single Chef KYC partner application review card with side-by-side PII/doc matching and AAL2 controls.
"use client";

import { CheckCircle2, ExternalLink, MapPin } from "lucide-react";

import { Badge, Card, CardContent, CardHeader } from "@/components/ui";
import { APPLICATION_STATUS_META } from "@/features/partner/types";
import { formatIstDateTime } from "@/lib/utils/ist-format";

import { AdminIdentityMatchPanel } from "./admin-identity-match-panel";
import { AdminVerificationControls } from "./admin-verification-controls";

import type { PartnerKycQueueItemView } from "./admin-ops.types";

export interface PartnerKycCardProps {
  readonly item: PartnerKycQueueItemView;
  readonly storageConfigured?: boolean | undefined;
  readonly isSubmitting: boolean;
  readonly onDecision: (
    applicationId: string,
    decision: "approved" | "changes_requested" | "rejected",
    note: string,
    options?: {
      readonly grantVerifiedBadge?: boolean | undefined;
      readonly fssaiVerified?: boolean | undefined;
    }
  ) => Promise<void>;
}

/** Renders applicant kitchen metadata, side-by-side PII + docs, and AAL2 verification actions. */
export function PartnerKycCard({ item, isSubmitting, onDecision }: PartnerKycCardProps) {
  const statusMeta = APPLICATION_STATUS_META[item.status];
  const mapUrl = `https://www.openstreetmap.org/?mlat=${item.latitude}&mlon=${item.longitude}#map=15/${item.latitude}/${item.longitude}`;

  const hasCompletePii = Boolean(
    item.legalFullName?.trim() && item.gender && item.dateOfBirth && item.privatePhone
  );
  const hasGovtId = item.documents.some((d) => d.slot === "identity_proof" && Boolean(d.objectKey));
  const hasFssaiDoc = item.documents.some(
    (d) => d.slot === "fssai_certificate" && Boolean(d.objectKey)
  );

  return (
    <Card data-partner-app-id={item.id}>
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="font-display text-text-primary text-lg font-bold">{item.kitchenName}</h2>
            <p className="text-text-secondary text-xs">
              {item.applicantName}
              {item.applicantEmail ? ` (${item.applicantEmail})` : ""} · Updated{" "}
              {formatIstDateTime(item.updatedAt)}
            </p>
          </div>
          <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant={item.isPureVeg ? "success" : "neutral"}>
            {item.isPureVeg ? "100% Pure Veg" : "Mixed Kitchen"}
          </Badge>
          <Badge variant="neutral">FSSAI {item.fssaiNumber}</Badge>
          <Badge variant="neutral">
            {item.localityName} · {item.deliveryRadiusKm} km radius
          </Badge>
          {item.allGuidelinesAccepted ? (
            <Badge variant="success" className="gap-1">
              <CheckCircle2 aria-hidden="true" className="size-3" />
              <span>
                5/5 Guidelines Signed Off
                {item.guidelinesAcceptedAt
                  ? ` (${formatIstDateTime(item.guidelinesAcceptedAt)})`
                  : ""}
              </span>
            </Badge>
          ) : (
            <Badge variant="warning">Guidelines incomplete</Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="border-border-subtle bg-surface-muted space-y-1.5 rounded-[var(--radius-md)] border p-3 text-xs">
          <p className="text-text-primary font-medium">{item.addressLine}</p>
          <p className="text-text-secondary">{item.cuisineSummary}</p>
          <a
            href={mapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-text-link inline-flex min-h-[var(--control-hit-size)] items-center gap-1 font-medium hover:underline"
          >
            <MapPin aria-hidden="true" className="size-3.5" />
            <span className="sm:hidden">View location pin</span>
            <span className="hidden sm:inline">
              Pin: {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
            </span>
            <ExternalLink aria-hidden="true" className="size-3" />
          </a>
        </div>

        <AdminIdentityMatchPanel
          cardId={item.id}
          current={{
            legalFullName: item.legalFullName,
            gender: item.gender,
            dateOfBirth: item.dateOfBirth,
            privatePhone: item.privatePhone,
          }}
          documents={item.documents}
        />

        {item.adminNote && item.status !== "submitted" ? (
          <p className="border-border-subtle bg-surface-muted text-text-secondary rounded-[var(--radius-md)] border p-3 text-xs">
            <strong className="text-text-primary">Review note:</strong> {item.adminNote}
          </p>
        ) : null}

        {item.status === "submitted" ? (
          <AdminVerificationControls
            cardId={item.id}
            mode="application"
            hasCompletePii={hasCompletePii}
            hasGovtId={hasGovtId}
            hasFssaiDoc={hasFssaiDoc}
            allowRequestChanges
            approveButtonLabel="Approve & Provision Kitchen"
            isSubmitting={isSubmitting}
            onSubmitDecision={async (payload) => {
              await onDecision(item.id, payload.decision, payload.note, {
                grantVerifiedBadge: payload.grantVerifiedBadge,
                fssaiVerified: payload.fssaiVerified,
              });
            }}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
