// src/features/partner/partner-kyc-slot-card.tsx
// Individual Step 3 KYC document card displaying preview thumbnail, status badge, retry, and file picker.
"use client";

import { CheckCircle2, FileText, FileUp, Loader2, RotateCw } from "lucide-react";

import { Badge, Button, Card, CardContent } from "@/components/ui";
import { requestPartnerKycUploadUrlAction } from "@/server/actions/partner.actions";

import type { KycUploadMimeType, PartnerKycSlot } from "@/lib/validation";

type KycUploadPrepData = Extract<
  Awaited<ReturnType<typeof requestPartnerKycUploadUrlAction>>,
  { readonly ok: true }
>["data"];

const AUTH_OR_INPUT_ERROR_CODES = new Set(["UNAUTHORIZED", "FORBIDDEN", "VALIDATION_ERROR"]);

/** Requests a short-lived presigned upload URL and classifies auth/input vs storage fallback. */
export async function requestPresignedSlotUpload(
  slot: PartnerKycSlot,
  contentType: KycUploadMimeType,
  fileSizeBytes: number
): Promise<
  | { readonly kind: "ok"; readonly data: KycUploadPrepData }
  | { readonly kind: "auth_error"; readonly message: string }
  | { readonly kind: "unavailable" }
> {
  try {
    const res = await requestPartnerKycUploadUrlAction({
      documentType: slot,
      contentType,
      fileSizeBytes,
    });
    if (!res.ok) {
      return AUTH_OR_INPUT_ERROR_CODES.has(res.error.code)
        ? { kind: "auth_error", message: res.error.message }
        : { kind: "unavailable" };
    }
    if (
      !res.data.configured ||
      res.data.storageUnavailable ||
      !res.data.uploadUrl ||
      !res.data.objectKey
    ) {
      return { kind: "unavailable" };
    }
    return { kind: "ok", data: res.data };
  } catch {
    return { kind: "unavailable" };
  }
}

export type ServerRelayUploadResult =
  | { readonly kind: "ok"; readonly objectKey: string }
  | { readonly kind: "unavailable" }
  | { readonly kind: "client_error"; readonly message: string }
  | { readonly kind: "network_error" };

/** Falls back to same-origin server upload relay when direct browser-to-R2 PUT is blocked (e.g. CORS). */
export async function uploadViaServerRelay(
  slot: PartnerKycSlot,
  file: File
): Promise<ServerRelayUploadResult> {
  try {
    const formData = new FormData();
    formData.set("documentType", slot);
    formData.set("file", file);

    const res = await fetch("/api/partner/kyc-upload", { method: "POST", body: formData });
    if (res.status === 413) {
      return {
        kind: "client_error",
        message: "Photo exceeds fallback upload limit (4 MB). Use a smaller image or continue.",
      };
    }

    const body = (await res.json().catch(() => null)) as {
      readonly ok?: boolean;
      readonly objectKey?: string;
      readonly storageUnavailable?: boolean;
      readonly error?: string;
    } | null;

    if (res.ok && body?.ok && typeof body.objectKey === "string") {
      return { kind: "ok", objectKey: body.objectKey };
    }
    if (body?.storageUnavailable) {
      return { kind: "unavailable" };
    }
    if (res.status >= 400 && res.status < 500 && typeof body?.error === "string") {
      return { kind: "client_error", message: body.error };
    }
    return { kind: "network_error" };
  } catch {
    return { kind: "network_error" };
  }
}

export interface KycSlotPreview {
  readonly url: string;
  readonly fileName: string;
  readonly isImage: boolean;
}

export interface PartnerKycSlotCardProps {
  readonly slot: PartnerKycSlot;
  readonly title: string;
  readonly helper: string;
  readonly uploadedKey?: string | undefined;
  readonly attachedFileName?: string | undefined;
  readonly preview?: KycSlotPreview | undefined;
  readonly isBusy: boolean;
  readonly retryMessage?: string | undefined;
  readonly onFileChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  readonly onRetry?: (() => void) | undefined;
}

/** Renders a single private KYC document slot with thumbnail preview, upload indicator, and retry button. */
export function PartnerKycSlotCard({
  slot,
  title,
  helper,
  uploadedKey,
  attachedFileName,
  preview,
  isBusy,
  retryMessage,
  onFileChange,
  onRetry,
}: PartnerKycSlotCardProps) {
  const inputId = `kyc-upload-${slot}`;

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
              {uploadedKey ? (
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
              <span>{isBusy ? "Uploading…" : uploadedKey ? "Replace file" : "Choose file"}</span>
            </label>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
