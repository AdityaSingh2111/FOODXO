// src/features/admin/partner-kyc-card.tsx
// Single Chef KYC partner application review card with R2 preview links and AAL2 decision actions.
"use client";

import { CheckCircle2, ExternalLink, FileCheck2, MapPin } from "lucide-react";
import { useState } from "react";

import { Badge, Button, Card, CardContent, CardHeader, Textarea } from "@/components/ui";
import { APPLICATION_STATUS_META } from "@/features/partner/types";
import { formatIstDateTime } from "@/lib/utils/ist-format";

import type { PartnerKycQueueItemView } from "./admin-ops.types";

export interface PartnerKycCardProps {
  readonly item: PartnerKycQueueItemView;
  readonly storageConfigured: boolean;
  readonly isSubmitting: boolean;
  readonly onDecision: (
    applicationId: string,
    decision: "approved" | "changes_requested" | "rejected",
    note: string
  ) => Promise<void>;
}

/** Renders applicant kitchen metadata, guidelines badge, KYC doc links, and review actions. */
export function PartnerKycCard({
  item,
  storageConfigured,
  isSubmitting,
  onDecision,
}: PartnerKycCardProps) {
  const [note, setNote] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const statusMeta = APPLICATION_STATUS_META[item.status];
  const mapUrl = `https://www.openstreetmap.org/?mlat=${item.latitude}&mlon=${item.longitude}#map=15/${item.latitude}/${item.longitude}`;

  async function submitDecision(decision: "approved" | "changes_requested" | "rejected") {
    const trimmed = note.trim();
    if (decision !== "approved" && trimmed.length < 3) {
      setErrorMsg("Enter a clear feedback note (at least 3 characters) before submitting.");
      return;
    }
    setErrorMsg(null);
    await onDecision(item.id, decision, trimmed);
  }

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
            <span>
              Pin: {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
            </span>
            <ExternalLink aria-hidden="true" className="size-3" />
          </a>
        </div>

        <div className="space-y-2">
          <p className="text-text-primary text-xs font-semibold">KYC Documents</p>
          <div className="flex flex-wrap items-center gap-2">
            {!storageConfigured ? (
              <Badge variant="warning">R2 storage not configured locally</Badge>
            ) : null}
            {item.documents.map((doc) => (
              <div key={doc.slot} className="inline-flex items-center gap-1.5">
                {doc.previewUrl ? (
                  <Button asChild variant="outline" size="md">
                    <a href={doc.previewUrl} target="_blank" rel="noopener noreferrer">
                      <FileCheck2 aria-hidden="true" className="size-4" />
                      <span>{doc.label}</span>
                      <ExternalLink aria-hidden="true" className="size-3" />
                    </a>
                  </Button>
                ) : (
                  <Badge variant={doc.objectKey ? "info" : "neutral"}>
                    {doc.label}: {doc.objectKey ? "Attached" : "Not uploaded"}
                  </Badge>
                )}
              </div>
            ))}
          </div>
        </div>

        {item.adminNote && item.status !== "submitted" ? (
          <p className="border-border-subtle bg-surface-muted text-text-secondary rounded-[var(--radius-md)] border p-3 text-xs">
            <strong className="text-text-primary">Review note:</strong> {item.adminNote}
          </p>
        ) : null}

        {item.status === "submitted" ? (
          <div className="border-border-subtle space-y-3 border-t pt-3">
            <div className="space-y-1.5">
              <label
                htmlFor={`kyc-note-${item.id}`}
                className="text-text-primary text-xs font-medium"
              >
                Reviewer feedback note (required for Request Changes or Reject)
              </label>
              <Textarea
                id={`kyc-note-${item.id}`}
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add approval notes or exact changes required from applicant"
              />
            </div>

            {errorMsg ? (
              <p role="alert" className="text-error text-xs font-medium">
                {errorMsg}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="md"
                isLoading={isSubmitting}
                onClick={() => void submitDecision("approved")}
              >
                Approve &amp; Provision Kitchen
              </Button>
              <Button
                type="button"
                variant="outline"
                size="md"
                disabled={isSubmitting}
                onClick={() => void submitDecision("changes_requested")}
              >
                Request Changes
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="md"
                disabled={isSubmitting}
                onClick={() => void submitDecision("rejected")}
              >
                Reject
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
