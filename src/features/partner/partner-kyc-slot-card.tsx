// src/features/partner/partner-kyc-slot-card.tsx
// Reusable private KYC & kitchen document slot card displaying status pill, preview, retry, and file picker.
"use client";

import { CheckCircle2, Clock, FileText, FileUp, Loader2, RotateCw } from "lucide-react";

import { Badge, Button, Card, CardContent } from "@/components/ui";

import type { PartnerKycSlot } from "@/lib/validation";

export interface KycSlotPreview {
  readonly url: string;
  readonly fileName: string;
  readonly isImage: boolean;
}

export interface KycSlotStatusBadge {
  readonly label: string;
  readonly variant: "success" | "info" | "warning" | "neutral";
}

export interface PartnerKycSlotCardProps {
  readonly slot: PartnerKycSlot;
  readonly title: string;
  readonly helper: string;
  readonly uploadedKey?: string | undefined;
  readonly attachedFileName?: string | undefined;
  readonly statusBadge?: KycSlotStatusBadge | undefined;
  readonly preview?: KycSlotPreview | undefined;
  readonly isBusy: boolean;
  readonly retryMessage?: string | undefined;
  readonly onFileChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  readonly onRetry?: (() => void) | undefined;
}

/** Renders a single private KYC or kitchen workspace slot with status pill, preview, and upload trigger. */
export function PartnerKycSlotCard({
  slot,
  title,
  helper,
  uploadedKey,
  attachedFileName,
  statusBadge,
  preview,
  isBusy,
  retryMessage,
  onFileChange,
  onRetry,
}: PartnerKycSlotCardProps) {
  const inputId = `kyc-upload-${slot}`;
  const hasFile = Boolean(
    uploadedKey || statusBadge?.variant === "success" || statusBadge?.variant === "warning"
  );

  return (
    <Card>
      <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-start gap-3">
          {preview ? (
            preview.isImage ? (
              // eslint-disable-next-line @next/next/no-img-element -- local blob preview via createObjectURL
              <img
                src={preview.url}
                alt={`${title} preview`}
                className="border-border-subtle size-12 shrink-0 rounded-[var(--radius-md)] border object-cover"
              />
            ) : (
              <div className="border-border-subtle bg-surface-muted text-text-secondary flex size-12 shrink-0 items-center justify-center rounded-[var(--radius-md)] border">
                <FileText aria-hidden="true" className="size-5" />
              </div>
            )
          ) : null}

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor={inputId} className="text-text-primary text-sm font-semibold">
                {title}
              </label>
              {statusBadge ? (
                <Badge variant={statusBadge.variant} className="gap-1">
                  {statusBadge.variant === "success" ? (
                    <CheckCircle2 aria-hidden="true" className="size-3" />
                  ) : statusBadge.variant === "warning" ? (
                    <Clock aria-hidden="true" className="size-3" />
                  ) : null}
                  <span>{statusBadge.label}</span>
                </Badge>
              ) : uploadedKey ? (
                <Badge variant="success" className="gap-1">
                  <CheckCircle2 aria-hidden="true" className="size-3" />
                  <span>Uploaded</span>
                </Badge>
              ) : attachedFileName ? (
                <Badge variant="info">Attached: {attachedFileName}</Badge>
              ) : null}
            </div>
            <p className="text-text-secondary text-xs">{helper}</p>
            {retryMessage ? (
              <p role="alert" className="text-error text-xs font-medium">
                {retryMessage}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {retryMessage && onRetry ? (
            <Button type="button" variant="outline" size="md" onClick={onRetry} disabled={isBusy}>
              <RotateCw aria-hidden="true" className="size-4" />
              <span>Retry upload</span>
            </Button>
          ) : null}
          <input
            id={inputId}
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            onChange={onFileChange}
            disabled={isBusy}
          />
          <Button asChild variant="outline" size="md" disabled={isBusy}>
            <label htmlFor={inputId} className="cursor-pointer">
              {isBusy ? (
                <Loader2
                  aria-hidden="true"
                  className="size-4 animate-spin motion-reduce:animate-none"
                />
              ) : (
                <FileUp aria-hidden="true" className="size-4" />
              )}
              <span>{isBusy ? "Uploading…" : hasFile ? "Replace file" : "Choose file"}</span>
            </label>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
